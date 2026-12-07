<?php
/**
 * Modelo Pedido
 * Maneja operaciones de base de datos para la tabla pedido
 */

namespace App\Models;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/Colaborador.php';
require_once __DIR__ . '/PedidoProducto.php';
require_once __DIR__ . '/PedidoPago.php';

class Pedido {
    private $db;

    public function __construct() {
        $this->db = getDB();
    }

    /**
     * Acepta id_colaborador_repartidor o (compat) id_repartidor como id de colaborador.
     */
    private function parseIdColaboradorRepartidor(array $data): ?int {
        $id = isset($data['id_colaborador_repartidor']) ? (int)$data['id_colaborador_repartidor'] : 0;
        if ($id <= 0 && isset($data['id_repartidor'])) {
            $id = (int)$data['id_repartidor'];
        }
        return $id > 0 ? $id : null;
    }

    /**
     * @param array<int,array<string,mixed>> $rows
     */
    private function attachPagos(array &$rows): void {
        if ($rows === []) {
            return;
        }
        $ids = array_map(static fn($r) => (int)($r['id_pedido'] ?? 0), $rows);
        $pp = new PedidoPago();
        $byPedido = $pp->getGroupedByPedidoIds($ids);
        foreach ($rows as &$r) {
            $id = (int)($r['id_pedido'] ?? 0);
            $r['pago_dividido'] = (int)($r['pago_dividido'] ?? 0);
            $r['pagos'] = $byPedido[$id] ?? [];
        }
        unset($r);
    }

    private function assertColaboradorRepartidor(?int $idColaborador): void {
        if ($idColaborador === null) {
            return;
        }
        $colab = new Colaborador();
        $fila = $colab->getById($idColaborador);
        if (!$fila || (int)($fila['es_repartidor'] ?? 0) !== 1) {
            throw new \Exception('Colaborador no válido o no está habilitado como repartidor (es_repartidor=1)');
        }
    }

    /**
     * Subconsulta: número consecutivo del pedido en el día calendario de hora_entrada (reinicia cada día).
     */
    private function sqlSelectNumeroComandaDia(): string {
        return "(SELECT COUNT(*)
                 FROM pedido p_num
                 WHERE DATE(p_num.hora_entrada) = DATE(p.hora_entrada)
                 AND (
                     p_num.hora_entrada < p.hora_entrada
                     OR (p_num.hora_entrada = p.hora_entrada AND p_num.id_pedido <= p.id_pedido)
                 )) AS numero_comanda_dia";
    }

    /**
     * Número consecutivo del día para un pedido (1 = primer pedido creado ese día).
     */
    public function getNumeroComandaDelDia(int $idPedido): int {
        if ($idPedido <= 0) {
            return 0;
        }
        try {
            $stmt = $this->db->prepare(
                "SELECT COUNT(*)
                 FROM pedido p_ref
                 INNER JOIN pedido p ON DATE(p.hora_entrada) = DATE(p_ref.hora_entrada)
                 WHERE p_ref.id_pedido = :id_pedido
                 AND (
                     p.hora_entrada < p_ref.hora_entrada
                     OR (p.hora_entrada = p_ref.hora_entrada AND p.id_pedido <= p_ref.id_pedido)
                 )"
            );
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            return max(0, (int)$stmt->fetchColumn());
        } catch (\PDOException $e) {
            throw new \Exception('Error al calcular número de comanda del día: ' . $e->getMessage());
        }
    }

    /**
     * Pedidos finalizados (status = 1) atendidos por el mesero indicado (coincidencia exacta de nombre tras TRIM).
     */
    public function getFinalizadosPorNombreMesero(string $nombreMesero): array {
        $nm = trim($nombreMesero);
        if ($nm === '') {
            return [];
        }
        try {
            $sql = "SELECT p.*, m.nombre_metodo AS metodo_pago_nombre,
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.status = 1 AND TRIM(COALESCE(p.nombre_mesero, '')) = :nm
                    ORDER BY p.hora_salida DESC, p.id_pedido DESC";
            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':nm', $nm, \PDO::PARAM_STR);
            $stmt->execute();
            $rows = $stmt->fetchAll();
            $this->attachPagos($rows);
            return $rows;
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener registros de pedidos: " . $e->getMessage());
        }
    }

    /**
     * Un pedido activo por id (incluye método de pago), o null.
     */
    public function getActivoById(int $idPedido): ?array {
        if ($idPedido <= 0) {
            return null;
        }
        try {
            $sql = "SELECT p.*, m.nombre_metodo AS metodo_pago_nombre,
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor,
                           {$this->sqlSelectNumeroComandaDia()}
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.id_pedido = :id_pedido AND p.status = 0
                    LIMIT 1";
            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            $row = $stmt->fetch();
            if (!$row) {
                return null;
            }
            $rows = [$row];
            $this->attachPagos($rows);
            return $rows[0];
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener el pedido: " . $e->getMessage());
        }
    }

    /**
     * Obtener pedidos activos (status = 0)
     */
    public function getActivos(): array {
        try {
            $sql = "SELECT p.*, m.nombre_metodo AS metodo_pago_nombre,
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor,
                           {$this->sqlSelectNumeroComandaDia()}
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.status = 0
                    ORDER BY p.fecha DESC, p.hora_entrada DESC";
            $stmt = $this->db->query($sql);
            $rows = $stmt->fetchAll();
            $this->attachPagos($rows);
            return $rows;
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener pedidos activos: " . $e->getMessage());
        }
    }

    /**
     * Pedidos activos asignados a un repartidor (id_colaborador_repartidor).
     */
    public function getActivosPorRepartidor(int $idColaborador): array {
        if ($idColaborador <= 0) {
            return [];
        }
        try {
            $sql = "SELECT p.*, m.nombre_metodo AS metodo_pago_nombre,
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor,
                           {$this->sqlSelectNumeroComandaDia()}
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.status = 0 AND p.id_colaborador_repartidor = :id_colaborador
                    ORDER BY p.fecha DESC, p.hora_entrada DESC";
            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':id_colaborador', $idColaborador, \PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();
            $this->attachPagos($rows);
            return $rows;
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener pedidos del repartidor: " . $e->getMessage());
        }
    }

    /** Verifica si un pedido activo está asignado al repartidor indicado. */
    public function perteneceARepartidor(int $idPedido, int $idColaborador): bool {
        if ($idPedido <= 0 || $idColaborador <= 0) {
            return false;
        }
        try {
            $stmt = $this->db->prepare(
                'SELECT 1 FROM pedido
                 WHERE id_pedido = :id_pedido AND status = 0 AND id_colaborador_repartidor = :id_colaborador
                 LIMIT 1'
            );
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->bindValue(':id_colaborador', $idColaborador, \PDO::PARAM_INT);
            $stmt->execute();
            return (bool)$stmt->fetchColumn();
        } catch (\PDOException $e) {
            throw new \Exception('Error al verificar pedido del repartidor: ' . $e->getMessage());
        }
    }

    /**
     * Marca pedido como finalizado (status = 1) y registra hora de salida.
     * tiene_nota = 1 deja el pedido disponible para revisión y corrección en el corte del día.
     */
    public function finalizar(int $idPedido, bool $tieneNota = false): array {
        try {
            if ($idPedido <= 0) {
                throw new \Exception("Pedido no válido");
            }
            $now = date('Y-m-d H:i:s');
            $flag = $tieneNota ? 1 : 0;
            $stmt = $this->db->prepare(
                "UPDATE pedido
                 SET status = 1, hora_salida = :hora_salida, tiene_nota = :tiene_nota
                 WHERE id_pedido = :id_pedido AND status = 0"
            );
            $stmt->bindValue(':hora_salida', $now, \PDO::PARAM_STR);
            $stmt->bindValue(':tiene_nota', $flag, \PDO::PARAM_INT);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                throw new \Exception("Pedido no encontrado o ya finalizado");
            }
            return [
                'success' => true,
                'message' => 'Pedido finalizado',
                'data' => ['id_pedido' => $idPedido, 'tiene_nota' => $flag],
            ];
        } catch (\PDOException $e) {
            throw new \Exception("Error al finalizar pedido: " . $e->getMessage());
        }
    }

    /**
     * Corrige cualquier pedido desde el corte de caja (gerente).
     * Actualiza cliente, nota, cantidades (conserva el precio cobrado), quita productos y, si el pago no está dividido, el método.
     *
     * @param array{id_pedido?:int,nombre_cliente?:string,notas?:string,id_metodo_pago?:int,lineas?:list<array{id_producto?:int,cantidad?:int}>} $data
     */
    public function corregirPedidoDesdeCorte(array $data): array {
        $idPedido = (int)($data['id_pedido'] ?? 0);
        if ($idPedido <= 0) {
            throw new \Exception('id_pedido requerido');
        }

        $stmt = $this->db->prepare(
            'SELECT status, pago_dividido FROM pedido WHERE id_pedido = :id_pedido LIMIT 1'
        );
        $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
        $stmt->execute();
        $actual = $stmt->fetch();
        if (!$actual) {
            throw new \Exception('Pedido no encontrado');
        }

        $nombre = trim((string)($data['nombre_cliente'] ?? ''));
        if ($nombre === '') {
            throw new \Exception('El nombre del cliente es requerido');
        }
        $notas = trim((string)($data['notas'] ?? ''));
        $notasDb = $notas === '' ? null : $notas;

        $lineas = $data['lineas'] ?? [];
        if (!is_array($lineas)) {
            throw new \Exception('lineas debe ser una lista');
        }

        $idMetodo = isset($data['id_metodo_pago']) ? (int)$data['id_metodo_pago'] : 0;
        if ($idMetodo > 0 && (int)$actual['pago_dividido'] === 1) {
            throw new \Exception('Este pedido tiene pago dividido. El método de pago no se cambia desde el corte.');
        }

        $this->db->beginTransaction();
        try {
            $upd = $this->db->prepare(
                'UPDATE pedido
                 SET nombre_cliente = :nombre_cliente, notas = :notas
                 WHERE id_pedido = :id_pedido'
            );
            $upd->bindValue(':nombre_cliente', $nombre, \PDO::PARAM_STR);
            if ($notasDb === null) {
                $upd->bindValue(':notas', null, \PDO::PARAM_NULL);
            } else {
                $upd->bindValue(':notas', $notasDb, \PDO::PARAM_STR);
            }
            $upd->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $upd->execute();

            $selLinea = $this->db->prepare(
                'SELECT precio_unitario FROM pedido_producto
                 WHERE id_pedido = :id_pedido AND id_producto = :id_producto'
            );
            $updLinea = $this->db->prepare(
                'UPDATE pedido_producto
                 SET cantidad = :cantidad, subtotal = :subtotal
                 WHERE id_pedido = :id_pedido AND id_producto = :id_producto'
            );

            $idsMantener = [];
            foreach ($lineas as $linea) {
                if (!is_array($linea)) {
                    throw new \Exception('Cada línea debe incluir producto y cantidad');
                }
                $idProducto = (int)($linea['id_producto'] ?? 0);
                $cantidad = (int)($linea['cantidad'] ?? 0);
                if ($idProducto <= 0 || $cantidad < 1) {
                    throw new \Exception('Cada producto debe tener una cantidad de 1 o más');
                }
                $selLinea->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $selLinea->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                $selLinea->execute();
                $rowLinea = $selLinea->fetch();
                if (!$rowLinea) {
                    throw new \Exception('La línea no existe en este pedido');
                }
                $precio = (float)$rowLinea['precio_unitario'];
                $subtotal = round($precio * $cantidad, 2);
                $updLinea->bindValue(':cantidad', $cantidad, \PDO::PARAM_INT);
                $updLinea->bindValue(':subtotal', $subtotal);
                $updLinea->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $updLinea->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                $updLinea->execute();
                $idsMantener[] = $idProducto;
            }

            if ($idsMantener === []) {
                $delLineas = $this->db->prepare('DELETE FROM pedido_producto WHERE id_pedido = :id_pedido');
                $delLineas->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $delLineas->execute();
            } else {
                $placeholders = [];
                foreach ($idsMantener as $i => $idProdMantener) {
                    $placeholders[] = ':keep' . $i;
                }
                $delLineas = $this->db->prepare(
                    'DELETE FROM pedido_producto
                     WHERE id_pedido = :id_pedido AND id_producto NOT IN (' . implode(', ', $placeholders) . ')'
                );
                $delLineas->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                foreach ($idsMantener as $i => $idProdMantener) {
                    $delLineas->bindValue(':keep' . $i, $idProdMantener, \PDO::PARAM_INT);
                }
                $delLineas->execute();
            }

            $pp = new PedidoProducto();
            $total = $pp->refrescarTotalPedido($idPedido);
            $this->db->commit();
        } catch (\Exception $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }

        if ($idMetodo > 0) {
            $ppago = new PedidoPago();
            $ppago->setPagoUnico($idPedido, $idMetodo, $total);
        }

        return [
            'success' => true,
            'message' => 'Pedido actualizado desde el corte',
            'data' => [
                'id_pedido' => $idPedido,
                'total' => $total,
            ],
        ];
    }

    /**
     * Elimina un pedido activo (y sus líneas por CASCADE)
     */
    public function eliminar(int $idPedido): array {
        try {
            if ($idPedido <= 0) {
                throw new \Exception("Pedido no válido");
            }
            $stmt = $this->db->prepare("DELETE FROM pedido WHERE id_pedido = :id_pedido AND status = 0");
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                throw new \Exception("Pedido no encontrado o no se puede eliminar");
            }
            return [
                'success' => true,
                'message' => 'Pedido eliminado',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception("Error al eliminar pedido: " . $e->getMessage());
        }
    }

    /**
     * Crear un nuevo pedido sencillo (sin líneas aún)
     *
     * Datos esperados:
     * - nombre_cliente (string, requerido)
     * - notas (string, opcional)
     * - nombre_mesero (string, opcional)
     * - id_metodo_pago (int, opcional, por defecto 1)
     * - id_colaborador_repartidor (int|null, opcional) colaborador usuario repartidor
     * - id_repartidor (alias opcional del id de colaborador, compatibilidad)
     * - costo_envio (float, opcional, default 0)
     */
    public function create(array $data): array {
        try {
            $nombreCliente = trim((string)($data['nombre_cliente'] ?? ''));
            $notas = isset($data['notas']) ? trim((string)$data['notas']) : null;
            if ($notas === '') {
                $notas = null;
            }
            $nombreMesero = isset($data['nombre_mesero']) ? trim((string)$data['nombre_mesero']) : null;
            $idMetodoPago = isset($data['id_metodo_pago']) ? (int)$data['id_metodo_pago'] : 1;

            $idColabRep = $this->parseIdColaboradorRepartidor($data);

            $costoEnvio = isset($data['costo_envio']) ? (float)$data['costo_envio'] : 0.0;
            if ($costoEnvio < 0) {
                $costoEnvio = 0.0;
            }

            if ($nombreCliente === '') {
                throw new \Exception("El nombre del cliente es requerido");
            }

            $this->assertColaboradorRepartidor($idColabRep);

            $now = date('Y-m-d H:i:s');

            $sql = "INSERT INTO pedido (id_metodo_pago, id_colaborador_repartidor, status, nombre_cliente, notas, nombre_mesero, total, factura, costo_envio, fecha, hora_entrada)
                    VALUES (:id_metodo_pago, :id_colaborador_repartidor, 0, :nombre_cliente, :notas, :nombre_mesero, 0.00, 0.00, :costo_envio, :fecha, :hora_entrada)";

            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':id_metodo_pago', $idMetodoPago, \PDO::PARAM_INT);
            $stmt->bindValue(':id_colaborador_repartidor', $idColabRep, $idColabRep === null ? \PDO::PARAM_NULL : \PDO::PARAM_INT);
            $stmt->bindValue(':nombre_cliente', $nombreCliente, \PDO::PARAM_STR);
            $stmt->bindValue(':notas', $notas, $notas === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
            $stmt->bindValue(':nombre_mesero', $nombreMesero, $nombreMesero === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
            $stmt->bindValue(':costo_envio', $costoEnvio);
            $stmt->bindValue(':fecha', $now);
            $stmt->bindValue(':hora_entrada', $now);
            $stmt->execute();

            $idPedido = (int)$this->db->lastInsertId();

            $pp = new PedidoProducto();
            $pp->refrescarTotalPedido($idPedido);

            $pagosDivididos = $data['pagos_divididos'] ?? null;
            if (is_array($pagosDivididos) && count($pagosDivididos) > 0) {
                $pedidoRow = $this->getActivoById($idPedido);
                $total = (float)($pedidoRow['total'] ?? 0);
                $ppago = new PedidoPago();
                $ppago->replacePagos($idPedido, $pagosDivididos, $total);
            }

            return [
                'success' => true,
                'message' => 'Pedido creado exitosamente',
                'data' => [
                    'id_pedido' => $idPedido,
                    'numero_comanda_dia' => $this->getNumeroComandaDelDia($idPedido),
                ],
            ];
        } catch (\PDOException $e) {
            throw new \Exception("Error al crear pedido: " . $e->getMessage());
        }
    }

    /**
     * Actualiza repartidor y costo de envío en un pedido activo; recalcula total.
     *
     * @param array{id_pedido?:int,id_colaborador_repartidor?:int|null,id_repartidor?:int|null,costo_envio?:float,notas?:string|null} $data
     */
    public function updateDatosEnvio(array $data): array {
        try {
            $idPedido = (int)($data['id_pedido'] ?? 0);
            if ($idPedido <= 0) {
                throw new \Exception('id_pedido requerido');
            }

            $idColabRep = $this->parseIdColaboradorRepartidor($data);

            $costoEnvio = isset($data['costo_envio']) ? (float)$data['costo_envio'] : 0.0;
            if ($costoEnvio < 0) {
                $costoEnvio = 0.0;
            }
            $notas = isset($data['notas']) ? trim((string)$data['notas']) : null;
            if ($notas === '') {
                $notas = null;
            }

            $this->assertColaboradorRepartidor($idColabRep);

            $stmt = $this->db->prepare(
                'UPDATE pedido SET id_colaborador_repartidor = :id_colaborador_repartidor, costo_envio = :costo_envio, notas = :notas
                 WHERE id_pedido = :id_pedido AND status = 0'
            );
            $stmt->bindValue(':id_colaborador_repartidor', $idColabRep, $idColabRep === null ? \PDO::PARAM_NULL : \PDO::PARAM_INT);
            $stmt->bindValue(':costo_envio', $costoEnvio);
            $stmt->bindValue(':notas', $notas, $notas === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                $actual = $this->getActivoById($idPedido);
                if (!$actual) {
                    throw new \Exception('Pedido no encontrado o ya finalizado');
                }
            }

            $pp = new PedidoProducto();
            $pp->refrescarTotalPedido($idPedido);

            return [
                'success' => true,
                'message' => 'Envío actualizado',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception('Error al actualizar envío: ' . $e->getMessage());
        }
    }

    /**
     * Igual que updateDatosEnvio pero para pedidos finalizados (status = 1), p. ej. corrección desde corte de caja.
     *
     * @param array{id_pedido?:int,id_colaborador_repartidor?:int|null,id_repartidor?:int|null,costo_envio?:float} $data
     */
    public function updateDatosEnvioPedidoFinalizado(array $data): array {
        try {
            $idPedido = (int)($data['id_pedido'] ?? 0);
            if ($idPedido <= 0) {
                throw new \Exception('id_pedido requerido');
            }

            $idColabRep = $this->parseIdColaboradorRepartidor($data);

            $costoEnvio = isset($data['costo_envio']) ? (float)$data['costo_envio'] : 0.0;
            if ($costoEnvio < 0) {
                $costoEnvio = 0.0;
            }

            $this->assertColaboradorRepartidor($idColabRep);

            $stmt = $this->db->prepare(
                'UPDATE pedido SET id_colaborador_repartidor = :id_colaborador_repartidor, costo_envio = :costo_envio
                 WHERE id_pedido = :id_pedido'
            );
            $stmt->bindValue(':id_colaborador_repartidor', $idColabRep, $idColabRep === null ? \PDO::PARAM_NULL : \PDO::PARAM_INT);
            $stmt->bindValue(':costo_envio', $costoEnvio);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                $chk = $this->db->prepare('SELECT 1 FROM pedido WHERE id_pedido = :id_pedido LIMIT 1');
                $chk->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $chk->execute();
                if (!$chk->fetchColumn()) {
                    throw new \Exception('Pedido no encontrado');
                }
            }

            $pp = new PedidoProducto();
            $pp->refrescarTotalPedido($idPedido);

            return [
                'success' => true,
                'message' => 'Envío / repartidor actualizado (pedido finalizado)',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception('Error al actualizar envío del pedido finalizado: ' . $e->getMessage());
        }
    }

    /**
     * Actualiza método de pago en un pedido activo (status = 0).
     *
     * @param array{id_pedido?:int,id_metodo_pago?:int} $data
     */
    public function updateMetodoPago(array $data): array {
        try {
            $idPedido = (int)($data['id_pedido'] ?? 0);
            if ($idPedido <= 0) {
                throw new \Exception('id_pedido requerido');
            }
            $idMetodoPago = (int)($data['id_metodo_pago'] ?? 0);
            if ($idMetodoPago <= 0) {
                throw new \Exception('id_metodo_pago requerido');
            }

            $chk = $this->db->prepare('SELECT 1 FROM metodo_pago WHERE id_metodo_pago = :id LIMIT 1');
            $chk->bindValue(':id', $idMetodoPago, \PDO::PARAM_INT);
            $chk->execute();
            if (!$chk->fetchColumn()) {
                throw new \Exception('Método de pago no válido');
            }

            $actual = $this->getActivoById($idPedido);
            if (!$actual) {
                throw new \Exception('Pedido no encontrado o ya finalizado');
            }

            $total = (float)($actual['total'] ?? 0);
            $ppago = new PedidoPago();
            if ((int)($actual['pago_dividido'] ?? 0) === 0
                && (int)($actual['id_metodo_pago'] ?? 0) === $idMetodoPago
            ) {
                return [
                    'success' => true,
                    'message' => 'Sin cambios',
                    'data' => ['id_pedido' => $idPedido],
                ];
            }

            $ppago->setPagoUnico($idPedido, $idMetodoPago, $total);

            return [
                'success' => true,
                'message' => 'Método de pago actualizado',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception('Error al actualizar método de pago: ' . $e->getMessage());
        }
    }

    /**
     * Guarda pagos divididos en pedido activo.
     *
     * @param array{id_pedido?:int,pagos?:list<array{id_metodo_pago?:int,monto?:float}>} $data
     */
    public function updatePagosDivididos(array $data): array {
        try {
            $idPedido = (int)($data['id_pedido'] ?? 0);
            if ($idPedido <= 0) {
                throw new \Exception('id_pedido requerido');
            }
            $pagos = $data['pagos'] ?? null;
            if (!is_array($pagos)) {
                throw new \Exception('pagos requerido (array de {id_metodo_pago, monto})');
            }

            $actual = $this->getActivoById($idPedido);
            if (!$actual) {
                throw new \Exception('Pedido no encontrado o ya finalizado');
            }

            $total = (float)($actual['total'] ?? 0);
            $ppago = new PedidoPago();
            $ppago->replacePagos($idPedido, $pagos, $total);

            return [
                'success' => true,
                'message' => 'Pagos divididos actualizados',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception('Error al actualizar pagos divididos: ' . $e->getMessage());
        }
    }
}

