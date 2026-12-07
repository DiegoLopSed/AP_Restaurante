<?php
/**
 * Modelo ReporteCaja
 * Genera el reporte de venta/corte de caja por día (pedidos finalizados).
 */

namespace App\Models;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/PedidoPago.php';

class ReporteCaja {
    private $db;

    /** Categorías cuyos productos cuentan como "makis" en el resumen del corte */
    private const CATEGORIAS_MAKI = [1, 5, 6, 7];

    /** Categoría de postres (unidades en resumen del corte) */
    private const CATEGORIA_POSTRE = 8;

    /** Categoría de bebidas (unidades en resumen del corte) */
    private const CATEGORIA_BEBIDA = 12;

    /** Producto contado de forma individual en el resumen del corte */
    private const NOMBRE_PRODUCTO_KUSHIAGUES_QUESO = 'Kushiagues de Queso';
    private const PATRON_ARROZ_YAKIMESHI = '%Arroz Yakimeshi%';

    /**
     * Insumos/ingredientes cuyos productos asociados se cuentan como "res/pollo" en el corte.
     * Se comparan TRIM(nombre) en tablas insumo e ingrediente (vinculadas vía producto_ingrediente).
     */
    private const NOMBRES_INSUMO_RES_POLLO = ['Filete de Res', 'Pechuga de Pollo'];

    public function __construct() {
        $this->db = getDB();
    }

    private function validarFechaYmd(string $fecha): string {
        $f = trim($fecha);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $f)) {
            throw new \Exception('Formato de fecha inválido. Usa YYYY-MM-DD');
        }
        return $f;
    }

    /**
     * @param string $fechaYmd YYYY-MM-DD (fecha local del servidor)
     * @param bool $finalizados Si true: solo status=1; si false: todos
     * @return array
     */
    public function getCorteCajaDia(string $fechaYmd, bool $finalizados = true): array {
        $fechaYmd = $this->validarFechaYmd($fechaYmd);
        $condStatus = $finalizados ? ' AND p.status = 1 ' : ' ';

        try {
            // Resumen: pago único vía id_metodo_pago; pago dividido vía pedido_pago
            $sqlResumen = "SELECT
                    COUNT(*) AS num_pedidos,
                    COALESCE(SUM(p.total), 0) AS total_ventas,
                    COALESCE(SUM(
                      CASE
                        WHEN COALESCE(p.pago_dividido, 0) = 1 THEN (
                          SELECT COALESCE(SUM(pp.monto), 0) FROM pedido_pago pp
                          WHERE pp.id_pedido = p.id_pedido AND pp.id_metodo_pago = 1
                        )
                        WHEN mp.id_metodo_pago = 1 THEN p.total
                        ELSE 0
                      END
                    ), 0) AS total_efectivo,
                    COALESCE(SUM(
                      CASE
                        WHEN COALESCE(p.pago_dividido, 0) = 1 THEN (
                          SELECT COALESCE(SUM(pp.monto), 0) FROM pedido_pago pp
                          WHERE pp.id_pedido = p.id_pedido AND pp.id_metodo_pago = 2
                        )
                        WHEN mp.id_metodo_pago = 2 THEN p.total
                        ELSE 0
                      END
                    ), 0) AS total_tarjeta,
                    COALESCE(SUM(
                      CASE
                        WHEN COALESCE(p.pago_dividido, 0) = 1 THEN (
                          SELECT COALESCE(SUM(pp.monto), 0) FROM pedido_pago pp
                          WHERE pp.id_pedido = p.id_pedido AND pp.id_metodo_pago NOT IN (1, 2)
                        )
                        WHEN mp.id_metodo_pago IS NOT NULL AND mp.id_metodo_pago NOT IN (1, 2) THEN p.total
                        ELSE 0
                      END
                    ), 0) AS total_transferencia,
                    COALESCE(SUM(p.costo_envio), 0) AS total_costo_envio,
                    SUM(CASE WHEN p.id_colaborador_repartidor IS NOT NULL THEN 1 ELSE 0 END) AS num_envios_con_repartidor
                FROM pedido p
                LEFT JOIN metodo_pago mp ON mp.id_metodo_pago = p.id_metodo_pago
                WHERE DATE(p.hora_entrada) = :fechaYmd {$condStatus}";

            $stmtResumen = $this->db->prepare($sqlResumen);
            $stmtResumen->bindValue(':fechaYmd', $fechaYmd, \PDO::PARAM_STR);
            $stmtResumen->execute();
            $resumen = $stmtResumen->fetch() ?: [];

            // Unidades vendidas de productos en categorías makis (suma de cantidad en líneas)
            $cats = self::CATEGORIAS_MAKI;
            $ph = implode(',', array_fill(0, count($cats), '?'));
            $sqlMakis = "SELECT COALESCE(SUM(pp.cantidad), 0) AS total_unidades_makis
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND pr.id_categoria IN ({$ph})";
            $stmtMakis = $this->db->prepare($sqlMakis);
            $stmtMakis->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $bi = 2;
            foreach ($cats as $idCat) {
                $stmtMakis->bindValue($bi, (int)$idCat, \PDO::PARAM_INT);
                $bi++;
            }
            $stmtMakis->execute();
            $rowMakis = $stmtMakis->fetch() ?: [];
            $totalUnidadesMakis = (int)($rowMakis['total_unidades_makis'] ?? 0);

            $sqlPostres = "SELECT COALESCE(SUM(pp.cantidad), 0) AS total_unidades_postres
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND pr.id_categoria = ?";
            $stmtPostres = $this->db->prepare($sqlPostres);
            $stmtPostres->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $stmtPostres->bindValue(2, self::CATEGORIA_POSTRE, \PDO::PARAM_INT);
            $stmtPostres->execute();
            $rowPostres = $stmtPostres->fetch() ?: [];
            $totalUnidadesPostres = (int)($rowPostres['total_unidades_postres'] ?? 0);

            $sqlBebidas = "SELECT COALESCE(SUM(pp.cantidad), 0) AS total_unidades_bebidas
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND pr.id_categoria = ?";
            $stmtBebidas = $this->db->prepare($sqlBebidas);
            $stmtBebidas->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $stmtBebidas->bindValue(2, self::CATEGORIA_BEBIDA, \PDO::PARAM_INT);
            $stmtBebidas->execute();
            $rowBebidas = $stmtBebidas->fetch() ?: [];
            $totalUnidadesBebidas = (int)($rowBebidas['total_unidades_bebidas'] ?? 0);

            $sqlPorBebida = "SELECT
                    pr.id_producto,
                    pr.nombre AS nombre_producto,
                    COALESCE(SUM(pp.cantidad), 0) AS unidades
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND pr.id_categoria = ?
                GROUP BY pr.id_producto, pr.nombre
                ORDER BY unidades DESC, pr.nombre ASC";
            $stmtPorBebida = $this->db->prepare($sqlPorBebida);
            $stmtPorBebida->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $stmtPorBebida->bindValue(2, self::CATEGORIA_BEBIDA, \PDO::PARAM_INT);
            $stmtPorBebida->execute();
            $porBebidaRows = $stmtPorBebida->fetchAll() ?: [];
            $porBebida = [];
            foreach ($porBebidaRows as $rb) {
                $porBebida[] = [
                    'id_producto' => (int)($rb['id_producto'] ?? 0),
                    'nombre_producto' => (string)($rb['nombre_producto'] ?? ''),
                    'unidades' => (int)($rb['unidades'] ?? 0),
                ];
            }

            $sqlKushiaguesQueso = "SELECT COALESCE(SUM(pp.cantidad), 0) AS total_unidades_kushiagues_queso
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND TRIM(pr.nombre) = ?";
            $stmtKushiaguesQueso = $this->db->prepare($sqlKushiaguesQueso);
            $stmtKushiaguesQueso->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $stmtKushiaguesQueso->bindValue(2, self::NOMBRE_PRODUCTO_KUSHIAGUES_QUESO, \PDO::PARAM_STR);
            $stmtKushiaguesQueso->execute();
            $rowKushiaguesQueso = $stmtKushiaguesQueso->fetch() ?: [];
            $totalUnidadesKushiaguesQueso = (int)($rowKushiaguesQueso['total_unidades_kushiagues_queso'] ?? 0);

            $sqlPorArrozYakimeshi = "SELECT
                    pr.id_producto,
                    pr.nombre AS nombre_producto,
                    COALESCE(SUM(pp.cantidad), 0) AS unidades
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}
                  AND pr.nombre LIKE ?
                GROUP BY pr.id_producto, pr.nombre
                ORDER BY unidades DESC, pr.nombre ASC";
            $stmtPorArroz = $this->db->prepare($sqlPorArrozYakimeshi);
            $stmtPorArroz->bindValue(1, $fechaYmd, \PDO::PARAM_STR);
            $stmtPorArroz->bindValue(2, self::PATRON_ARROZ_YAKIMESHI, \PDO::PARAM_STR);
            $stmtPorArroz->execute();
            $porArrozYakimeshi = [];
            $totalUnidadesArrozYakimeshi = 0;
            foreach ($stmtPorArroz->fetchAll() ?: [] as $ra) {
                $unidades = (int)($ra['unidades'] ?? 0);
                $totalUnidadesArrozYakimeshi += $unidades;
                $porArrozYakimeshi[] = [
                    'id_producto' => (int)($ra['id_producto'] ?? 0),
                    'nombre_producto' => (string)($ra['nombre_producto'] ?? ''),
                    'unidades' => $unidades,
                ];
            }

            // Conteo por ingrediente: si un producto tiene ambos (res y pollo), debe contar ambas unidades (doble).
            $nombreRes = 'Filete de Res';
            $nombrePollo = 'Pechuga de Pollo';
            $sqlResPollo = "SELECT
                    COALESCE(SUM(
                      pp.cantidad * (
                        (CASE WHEN EXISTS (
                          SELECT 1
                          FROM producto_ingrediente pi
                          INNER JOIN ingrediente ing ON ing.id_ingrediente = pi.id_ingrediente
                          INNER JOIN insumo ins ON ins.id_insumo = ing.id_insumo
                          WHERE pi.id_producto = pr.id_producto
                            AND (TRIM(ins.nombre) = ? OR TRIM(ing.nombre) = ?)
                        ) THEN 1 ELSE 0 END)
                        +
                        (CASE WHEN EXISTS (
                          SELECT 1
                          FROM producto_ingrediente pi2
                          INNER JOIN ingrediente ing2 ON ing2.id_ingrediente = pi2.id_ingrediente
                          INNER JOIN insumo ins2 ON ins2.id_insumo = ing2.id_insumo
                          WHERE pi2.id_producto = pr.id_producto
                            AND (TRIM(ins2.nombre) = ? OR TRIM(ing2.nombre) = ?)
                        ) THEN 1 ELSE 0 END)
                      )
                    ), 0) AS total_unidades_res_pollo_doble,
                    COALESCE(SUM(
                      CASE WHEN EXISTS (
                        SELECT 1
                        FROM producto_ingrediente pi
                        INNER JOIN ingrediente ing ON ing.id_ingrediente = pi.id_ingrediente
                        INNER JOIN insumo ins ON ins.id_insumo = ing.id_insumo
                        WHERE pi.id_producto = pr.id_producto
                          AND (TRIM(ins.nombre) = ? OR TRIM(ing.nombre) = ?)
                      ) THEN pp.cantidad ELSE 0 END
                    ), 0) AS total_unidades_res,
                    COALESCE(SUM(
                      CASE WHEN EXISTS (
                        SELECT 1
                        FROM producto_ingrediente pi
                        INNER JOIN ingrediente ing ON ing.id_ingrediente = pi.id_ingrediente
                        INNER JOIN insumo ins ON ins.id_insumo = ing.id_insumo
                        WHERE pi.id_producto = pr.id_producto
                          AND (TRIM(ins.nombre) = ? OR TRIM(ing.nombre) = ?)
                      ) THEN pp.cantidad ELSE 0 END
                    ), 0) AS total_unidades_pollo
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = ? {$condStatus}";
            $stmtResPollo = $this->db->prepare($sqlResPollo);
            // doble: res, res, pollo, pollo
            $stmtResPollo->bindValue(1, $nombreRes, \PDO::PARAM_STR);
            $stmtResPollo->bindValue(2, $nombreRes, \PDO::PARAM_STR);
            $stmtResPollo->bindValue(3, $nombrePollo, \PDO::PARAM_STR);
            $stmtResPollo->bindValue(4, $nombrePollo, \PDO::PARAM_STR);
            // res total
            $stmtResPollo->bindValue(5, $nombreRes, \PDO::PARAM_STR);
            $stmtResPollo->bindValue(6, $nombreRes, \PDO::PARAM_STR);
            // pollo total
            $stmtResPollo->bindValue(7, $nombrePollo, \PDO::PARAM_STR);
            $stmtResPollo->bindValue(8, $nombrePollo, \PDO::PARAM_STR);
            // fecha
            $stmtResPollo->bindValue(9, $fechaYmd, \PDO::PARAM_STR);
            $stmtResPollo->execute();
            $rowResPollo = $stmtResPollo->fetch() ?: [];
            $totalUnidadesResPolloDoble = (int)($rowResPollo['total_unidades_res_pollo_doble'] ?? 0);
            $totalUnidadesRes = (int)($rowResPollo['total_unidades_res'] ?? 0);
            $totalUnidadesPollo = (int)($rowResPollo['total_unidades_pollo'] ?? 0);

            // Pedidos (con datos base)
            $sqlPedidos = "SELECT
                    p.id_pedido,
                    p.nombre_cliente,
                    TRIM(COALESCE(p.nombre_mesero, '')) AS nombre_mesero,
                    p.id_metodo_pago,
                    p.pago_dividido,
                    mp.nombre_metodo AS metodo_pago_nombre,
                    p.status,
                    p.total,
                    p.costo_envio,
                    p.id_colaborador_repartidor,
                    TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor,
                    p.hora_entrada,
                    p.hora_salida,
                    p.tiene_nota,
                    p.notas
                FROM pedido p
                LEFT JOIN metodo_pago mp ON mp.id_metodo_pago = p.id_metodo_pago
                LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                WHERE DATE(p.hora_entrada) = :fechaYmd {$condStatus}
                ORDER BY p.hora_entrada ASC, p.id_pedido DESC";

            $stmtPedidos = $this->db->prepare($sqlPedidos);
            $stmtPedidos->bindValue(':fechaYmd', $fechaYmd, \PDO::PARAM_STR);
            $stmtPedidos->execute();
            $pedidos = $stmtPedidos->fetchAll();

            $ppModel = new PedidoPago();
            $idsPedidos = array_map(static fn($p) => (int)($p['id_pedido'] ?? 0), $pedidos);
            $pagosPorPedido = $ppModel->getGroupedByPedidoIds($idsPedidos);
            foreach ($pedidos as &$pRow) {
                $idP = (int)($pRow['id_pedido'] ?? 0);
                $pRow['pago_dividido'] = (int)($pRow['pago_dividido'] ?? 0);
                $pRow['pagos'] = $pagosPorPedido[$idP] ?? [];
            }
            unset($pRow);

            $mapPedidos = [];
            foreach ($pedidos as &$p) {
                $id = (int)$p['id_pedido'];
                $p['lineas'] = [];
                $mapPedidos[$id] = &$p;
            }
            unset($p);

            // Líneas (para todos los pedidos del día)
            $sqlLineas = "SELECT
                    pp.id_pedido,
                    pp.id_producto,
                    pr.nombre AS nombre_producto,
                    pp.cantidad,
                    pp.precio_unitario,
                    pp.subtotal
                FROM pedido_producto pp
                INNER JOIN pedido p ON p.id_pedido = pp.id_pedido
                INNER JOIN productos pr ON pr.id_producto = pp.id_producto
                WHERE DATE(p.hora_entrada) = :fechaYmd {$condStatus}
                ORDER BY pp.id_pedido ASC, pr.nombre ASC";

            $stmtLineas = $this->db->prepare($sqlLineas);
            $stmtLineas->bindValue(':fechaYmd', $fechaYmd, \PDO::PARAM_STR);
            $stmtLineas->execute();
            $lineas = $stmtLineas->fetchAll();

            foreach ($lineas as $l) {
                $idPedido = (int)$l['id_pedido'];
                if (!isset($mapPedidos[$idPedido])) continue;
                $mapPedidos[$idPedido]['lineas'][] = [
                    'id_producto' => (int)$l['id_producto'],
                    'nombre_producto' => $l['nombre_producto'],
                    'cantidad' => (int)$l['cantidad'],
                    'precio_unitario' => (float)$l['precio_unitario'],
                    'subtotal' => (float)$l['subtotal'],
                ];
            }

            // Totales por mesero (solo con pedidos filtrados)
            $sqlPorMesero = "SELECT
                    TRIM(COALESCE(p.nombre_mesero, '')) AS nombre_mesero,
                    COUNT(*) AS num_pedidos,
                    COALESCE(SUM(p.total), 0) AS total_mesero
                FROM pedido p
                WHERE DATE(p.hora_entrada) = :fechaYmd {$condStatus}
                GROUP BY TRIM(COALESCE(p.nombre_mesero, ''))
                ORDER BY total_mesero DESC";

            $stmtPorMesero = $this->db->prepare($sqlPorMesero);
            $stmtPorMesero->bindValue(':fechaYmd', $fechaYmd, \PDO::PARAM_STR);
            $stmtPorMesero->execute();
            $porMeseroRows = $stmtPorMesero->fetchAll();

            $porMesero = [];
            foreach ($porMeseroRows as $r) {
                $nm = trim((string)($r['nombre_mesero'] ?? '')) ?: 'Sin mesero';
                $porMesero[] = [
                    'nombre_mesero' => $nm,
                    'num_pedidos' => (int)$r['num_pedidos'],
                    'total_mesero' => (float)$r['total_mesero'],
                ];
            }

            // Repartidor: solo conteo de pedidos y suma de cargo de envío (relevante para reparto)
            $sqlPorRepartidor = "SELECT
                    c.id_colaborador AS id_colaborador_repartidor,
                    TRIM(CONCAT(c.nombre, ' ', c.apellido)) AS nombre_repartidor,
                    COUNT(p.id_pedido) AS num_pedidos,
                    COALESCE(SUM(p.costo_envio), 0) AS total_envio
                FROM pedido p
                INNER JOIN colaboradores c ON c.id_colaborador = p.id_colaborador_repartidor
                WHERE DATE(p.hora_entrada) = :fechaYmd {$condStatus}
                  AND p.costo_envio > 0
                GROUP BY c.id_colaborador, c.nombre, c.apellido
                ORDER BY total_envio DESC, num_pedidos DESC";

            $stmtPorRep = $this->db->prepare($sqlPorRepartidor);
            $stmtPorRep->bindValue(':fechaYmd', $fechaYmd, \PDO::PARAM_STR);
            $stmtPorRep->execute();
            $porRepartidorRows = $stmtPorRep->fetchAll();

            $tv = (float)($resumen['total_ventas'] ?? 0);
            $tcEnv = (float)($resumen['total_costo_envio'] ?? 0);
            $tTarjeta = (float)($resumen['total_tarjeta'] ?? 0);
            $tTrans = (float)($resumen['total_transferencia'] ?? 0);
            // Lo que queda tras restar envíos cobrados, ventas con tarjeta y transfer u otros métodos (no efectivo)
            $totalNetoGlobal = $tv - $tcEnv - $tTarjeta - $tTrans;

            $porRepartidor = [];
            foreach ($porRepartidorRows as $r) {
                $n = (int)($r['num_pedidos'] ?? 0);
                $porRepartidor[] = [
                    'id_colaborador_repartidor' => (int)$r['id_colaborador_repartidor'],
                    'nombre_repartidor' => (string)$r['nombre_repartidor'],
                    'num_pedidos' => $n,
                    'total_envio' => (float)($r['total_envio'] ?? 0),
                    'num_envios' => $n,
                ];
            }

            return [
                'fecha' => $fechaYmd,
                'finalizados' => $finalizados,
                'resumen' => [
                    'num_pedidos' => (int)($resumen['num_pedidos'] ?? 0),
                    'total_ventas' => $tv,
                    'total_efectivo' => (float)($resumen['total_efectivo'] ?? 0),
                    'total_tarjeta' => (float)($resumen['total_tarjeta'] ?? 0),
                    'total_transferencia' => $tTrans,
                    'total_costo_envio' => $tcEnv,
                    'total_neto' => $totalNetoGlobal,
                    'num_envios_con_repartidor' => (int)($resumen['num_envios_con_repartidor'] ?? 0),
                    'total_unidades_makis' => $totalUnidadesMakis,
                    'categorias_maki_ids' => self::CATEGORIAS_MAKI,
                    'total_unidades_postres' => $totalUnidadesPostres,
                    'id_categoria_postre' => self::CATEGORIA_POSTRE,
                    'total_unidades_bebidas' => $totalUnidadesBebidas,
                    'id_categoria_bebida' => self::CATEGORIA_BEBIDA,
                    'total_unidades_kushiagues_queso' => $totalUnidadesKushiaguesQueso,
                    'nombre_producto_kushiagues_queso' => self::NOMBRE_PRODUCTO_KUSHIAGUES_QUESO,
                    'total_unidades_arroz_yakimeshi' => $totalUnidadesArrozYakimeshi,
                    'total_unidades_res_pollo_doble' => $totalUnidadesResPolloDoble,
                    'total_unidades_res' => $totalUnidadesRes,
                    'total_unidades_pollo' => $totalUnidadesPollo,
                    'nombres_insumo_res_pollo' => self::NOMBRES_INSUMO_RES_POLLO,
                ],
                'por_mesero' => $porMesero,
                'por_repartidor' => $porRepartidor,
                'por_bebida' => $porBebida,
                'por_arroz_yakimeshi' => $porArrozYakimeshi,
                'pedidos' => $pedidos,
            ];
        } catch (\PDOException $e) {
            throw new \Exception('Error al generar corte de caja: ' . $e->getMessage());
        }
    }
}

