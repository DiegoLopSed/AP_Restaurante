<?php
/**
 * ExportCorteCajaCsvController
 * GET: /backend/api/export_corte_caja_csv.php?id_corte_caja=ID
 * Descarga CSV con detalle del corte (pedidos y líneas).
 */

namespace App\Controllers;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../Models/CorteCaja.php';
require_once __DIR__ . '/../Models/ReporteCaja.php';
require_once __DIR__ . '/../Models/Colaborador.php';

class ExportCorteCajaCsvController {
    private $corteModel;
    private $reporteModel;

    public function __construct() {
        $this->corteModel = new \App\Models\CorteCaja();
        $this->reporteModel = new \App\Models\ReporteCaja();
    }

    private function esManager(array $colab): bool {
        $pos = strtolower((string)($colab['posicion'] ?? ''));
        return strpos($pos, 'gerente') !== false || strpos($pos, 'admin') !== false;
    }

    private function getBearerToken(): ?string {
        $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if ($h === '') {
            try {
                $all = function_exists('getallheaders') ? getallheaders() : [];
                foreach ($all as $k => $v) {
                    if (strtolower((string)$k) === 'authorization') {
                        $h = (string)$v;
                        break;
                    }
                }
            } catch (\Throwable $e) {
                // noop
            }
        }
        if ($h !== '' && preg_match('/Bearer\s+(\S+)/i', $h, $m)) {
            return trim($m[1]);
        }
        return null;
    }

    private function colaboradorDesdeToken(): ?array {
        $token = $this->getBearerToken();
        if ($token === null || $token === '') return null;

        $raw = base64_decode($token, true);
        if ($raw === false || $raw === '') {
            $tokenNorm = strtr($token, '-_', '+/');
            $pad = strlen($tokenNorm) % 4;
            if ($pad) $tokenNorm .= str_repeat('=', 4 - $pad);
            $raw = base64_decode($tokenNorm, true);
        }
        if ($raw === false || $raw === '') return null;
        if (strpos($raw, 'cliente:') === 0) return null;

        $parts = explode(':', $raw, 3);
        if (count($parts) < 2) return null;
        $id = (int)$parts[0];
        if ($id <= 0) return null;

        $col = new \App\Models\Colaborador();
        return $col->getById($id);
    }

    private function csvEscape($value): string {
        $s = (string)($value ?? '');
        $s = str_replace("\r", '', $s);
        $s = str_replace("\n", ' ', $s);
        if (strpos($s, '"') !== false) {
            $s = str_replace('"', '""', $s);
        }
        if (strpos($s, ',') !== false || strpos($s, '"') !== false) {
            $s = '"' . $s . '"';
        }
        return $s;
    }

    public function handleRequest(): void {
        if (ob_get_level()) ob_clean();

        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'OPTIONS') {
            http_response_code(200);
            return;
        }

        if ($method !== 'GET') {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'Método no permitido'], JSON_UNESCAPED_UNICODE);
            return;
        }

        try {
            $colab = $this->colaboradorDesdeToken();
            if (!$colab) {
                header('Content-Type: application/json; charset=utf-8');
                http_response_code(401);
                echo json_encode(['success' => false, 'message' => 'No autorizado.'], JSON_UNESCAPED_UNICODE);
                return;
            }
            if (!$this->esManager($colab)) {
                header('Content-Type: application/json; charset=utf-8');
                http_response_code(403);
                echo json_encode(['success' => false, 'message' => 'Acceso denegado.'], JSON_UNESCAPED_UNICODE);
                return;
            }

            $idCorte = isset($_GET['id_corte_caja']) ? (int)$_GET['id_corte_caja'] : 0;
            if ($idCorte <= 0) throw new \Exception('id_corte_caja requerido');

            $corte = $this->corteModel->getById($idCorte);
            if (!$corte) throw new \Exception('Corte no encontrado');

            $fecha = (string)$corte['fecha'];
            $finalizados = ((int)($corte['finalizados'] ?? 1)) === 1;

            $reporte = $this->reporteModel->getCorteCajaDia($fecha, $finalizados);

            $resumen = $reporte['resumen'] ?? [];
            $pedidos = $reporte['pedidos'] ?? [];

            $filename = 'corte_caja_' . $fecha . '_' . ($finalizados ? 'finalizados' : 'todos') . '.csv';
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename=' . $filename);

            $out = [];
            // Cabecera de resumen
            $out[] = implode(',', [
                $this->csvEscape('Tipo'),
                $this->csvEscape($finalizados ? 'Finalizados (status=1)' : 'Todos'),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Fecha'),
                $this->csvEscape($fecha),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Num pedidos'),
                $this->csvEscape((int)($resumen['num_pedidos'] ?? 0)),
            ]);
            $catsMaki = $resumen['categorias_maki_ids'] ?? [1, 5, 6, 7];
            $out[] = implode(',', [
                $this->csvEscape('Makis vendidos (uds., categorías ' . implode(',', array_map('intval', (array)$catsMaki)) . ')'),
                $this->csvEscape((int)($resumen['total_unidades_makis'] ?? 0)),
            ]);
            $idCatPostre = (int)($resumen['id_categoria_postre'] ?? 8);
            $out[] = implode(',', [
                $this->csvEscape('Postres vendidos (uds., categoría ' . $idCatPostre . ')'),
                $this->csvEscape((int)($resumen['total_unidades_postres'] ?? 0)),
            ]);
            $idCatBebida = (int)($resumen['id_categoria_bebida'] ?? 12);
            $out[] = implode(',', [
                $this->csvEscape('Bebidas vendidas (uds., categoría ' . $idCatBebida . ')'),
                $this->csvEscape((int)($resumen['total_unidades_bebidas'] ?? 0)),
            ]);
            $nombreKushiaguesQueso = (string)($resumen['nombre_producto_kushiagues_queso'] ?? 'Kushiagues de Queso');
            $out[] = implode(',', [
                $this->csvEscape($nombreKushiaguesQueso . ' (uds.)'),
                $this->csvEscape((int)($resumen['total_unidades_kushiagues_queso'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Arroz Yakimeshi, todas las variantes (uds.)'),
                $this->csvEscape((int)($resumen['total_unidades_arroz_yakimeshi'] ?? 0)),
            ]);
            $nombresRp = $resumen['nombres_insumo_res_pollo'] ?? ['Filete de Res', 'Pechuga de Pollo'];
            $out[] = implode(',', [
                $this->csvEscape('Productos con res/pollo (uds.; ingrediente insumo: ' . implode(', ', array_map('strval', (array)$nombresRp)) . ')'),
                $this->csvEscape((int)($resumen['total_unidades_res_pollo_doble'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('…solo Res (uds.)'),
                $this->csvEscape((int)($resumen['total_unidades_res'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('…solo Pollo (uds.)'),
                $this->csvEscape((int)($resumen['total_unidades_pollo'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Total ventas'),
                $this->csvEscape((string)($resumen['total_ventas'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Total efectivo'),
                $this->csvEscape((string)($resumen['total_efectivo'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Total tarjeta'),
                $this->csvEscape((string)($resumen['total_tarjeta'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Total transferencias (otros métodos)'),
                $this->csvEscape((string)($resumen['total_transferencia'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Total costo envío (suma)'),
                $this->csvEscape((string)($resumen['total_costo_envio'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Neto (ventas - envíos - tarjeta - transferencias)'),
                $this->csvEscape((string)($resumen['total_neto'] ?? 0)),
            ]);
            $out[] = implode(',', [
                $this->csvEscape('Pedidos con repartidor asignado'),
                $this->csvEscape((string)($resumen['num_envios_con_repartidor'] ?? 0)),
            ]);
            $out[] = ''; // línea en blanco

            $porBebida = $reporte['por_bebida'] ?? [];
            $out[] = implode(',', [
                $this->csvEscape('Por bebida (categoría 12)'),
                $this->csvEscape('id_producto'),
                $this->csvEscape('nombre'),
                $this->csvEscape('unidades'),
            ]);
            foreach ($porBebida as $pb) {
                $out[] = implode(',', [
                    '',
                    $this->csvEscape((string)($pb['id_producto'] ?? '')),
                    $this->csvEscape((string)($pb['nombre_producto'] ?? '')),
                    $this->csvEscape((string)($pb['unidades'] ?? 0)),
                ]);
            }
            $out[] = '';

            $porArroz = $reporte['por_arroz_yakimeshi'] ?? [];
            $out[] = implode(',', [
                $this->csvEscape('Por Arroz Yakimeshi'),
                $this->csvEscape('id_producto'),
                $this->csvEscape('nombre'),
                $this->csvEscape('unidades'),
            ]);
            foreach ($porArroz as $pa) {
                $out[] = implode(',', [
                    '',
                    $this->csvEscape((string)($pa['id_producto'] ?? '')),
                    $this->csvEscape((string)($pa['nombre_producto'] ?? '')),
                    $this->csvEscape((string)($pa['unidades'] ?? 0)),
                ]);
            }
            $out[] = '';

            $porRep = $reporte['por_repartidor'] ?? [];
            $out[] = implode(',', [
                $this->csvEscape('Por repartidor (pedidos con cargo de envío > 0)'),
                $this->csvEscape('id'),
                $this->csvEscape('nombre'),
                $this->csvEscape('num_pedidos'),
                $this->csvEscape('total_envio'),
            ]);
            foreach ($porRep as $pr) {
                $out[] = implode(',', [
                    '',
                    $this->csvEscape((string)($pr['id_colaborador_repartidor'] ?? '')),
                    $this->csvEscape((string)($pr['nombre_repartidor'] ?? '')),
                    $this->csvEscape((string)($pr['num_pedidos'] ?? ($pr['num_envios'] ?? 0))),
                    $this->csvEscape((string)($pr['total_envio'] ?? 0)),
                ]);
            }
            $out[] = '';

            // Encabezado de detalle
            $out[] = implode(',', [
                $this->csvEscape('id_pedido'),
                $this->csvEscape('hora_entrada'),
                $this->csvEscape('hora_salida'),
                $this->csvEscape('cliente'),
                $this->csvEscape('mesero'),
                $this->csvEscape('repartidor'),
                $this->csvEscape('costo_envio'),
                $this->csvEscape('pago'),
                $this->csvEscape('total_pedido'),
                $this->csvEscape('id_producto'),
                $this->csvEscape('producto'),
                $this->csvEscape('cantidad'),
                $this->csvEscape('subtotal'),
                $this->csvEscape('tiene_nota'),
                $this->csvEscape('notas'),
            ]);

            foreach ($pedidos as $p) {
                $lineas = $p['lineas'] ?? [];
                if (!$lineas || count($lineas) === 0) {
                    $out[] = implode(',', [
                        $this->csvEscape($p['id_pedido'] ?? ''),
                        $this->csvEscape($p['hora_entrada'] ?? ''),
                        $this->csvEscape($p['hora_salida'] ?? ''),
                        $this->csvEscape($p['nombre_cliente'] ?? ''),
                        $this->csvEscape($p['nombre_mesero'] ?? ''),
                        $this->csvEscape($p['nombre_repartidor'] ?? ''),
                        $this->csvEscape($p['costo_envio'] ?? 0),
                        $this->csvEscape($p['metodo_pago_nombre'] ?? ''),
                        $this->csvEscape($p['total'] ?? 0),
                        '',
                        '',
                        '',
                        '',
                        $this->csvEscape((string)($p['tiene_nota'] ?? 0)),
                        $this->csvEscape($p['notas'] ?? ''),
                    ]);
                    continue;
                }

                foreach ($lineas as $l) {
                    $out[] = implode(',', [
                        $this->csvEscape($p['id_pedido'] ?? ''),
                        $this->csvEscape($p['hora_entrada'] ?? ''),
                        $this->csvEscape($p['hora_salida'] ?? ''),
                        $this->csvEscape($p['nombre_cliente'] ?? ''),
                        $this->csvEscape($p['nombre_mesero'] ?? ''),
                        $this->csvEscape($p['nombre_repartidor'] ?? ''),
                        $this->csvEscape($p['costo_envio'] ?? 0),
                        $this->csvEscape($p['metodo_pago_nombre'] ?? ''),
                        $this->csvEscape($p['total'] ?? 0),
                        $this->csvEscape($l['id_producto'] ?? ''),
                        $this->csvEscape($l['nombre_producto'] ?? ''),
                        $this->csvEscape($l['cantidad'] ?? ''),
                        $this->csvEscape($l['subtotal'] ?? 0),
                        $this->csvEscape((string)($p['tiene_nota'] ?? 0)),
                        $this->csvEscape($p['notas'] ?? ''),
                    ]);
                }
            }

            echo implode("\n", $out);
        } catch (\Exception $e) {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
        }
    }
}

