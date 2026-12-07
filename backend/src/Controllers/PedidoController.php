<?php
/**
 * Controlador de Pedidos
 * Maneja las peticiones HTTP para la gestión de pedidos
 */

namespace App\Controllers;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../Models/Pedido.php';
require_once __DIR__ . '/../Models/Colaborador.php';
require_once __DIR__ . '/../Helpers/ColaboradorAuth.php';

class PedidoController {
    private $model;

    public function __construct() {
        $this->model = new \App\Models\Pedido();
    }

    private function esManager(array $colab): bool {
        return \App\Helpers\ColaboradorAuth::esManager($colab);
    }

    private function esRepartidor(array $colab): bool {
        return \App\Helpers\ColaboradorAuth::esRepartidor($colab);
    }

    private function colaboradorDesdeToken(): ?array {
        return \App\Helpers\ColaboradorAuth::colaboradorDesdeToken();
    }

    /** @throws \Exception */
    private function rechazarRepartidorSolo(?array $colab): void {
        if (\App\Helpers\ColaboradorAuth::esRepartidorSolo($colab)) {
            throw new \Exception('Los repartidores no tienen permiso para esta acción.');
        }
    }

    /** @throws \Exception */
    private function assertRepartidorPuedeAccederPedido(?array $colab, int $idPedido): void {
        if (!\App\Helpers\ColaboradorAuth::esRepartidorSolo($colab)) {
            return;
        }
        $idColaborador = (int)($colab['id_colaborador'] ?? 0);
        if (!$this->model->perteneceARepartidor($idPedido, $idColaborador)) {
            throw new \Exception('No autorizado para acceder a este pedido.');
        }
    }

    public function handleRequest() {
        if (ob_get_level()) {
            ob_clean();
        }

        $method = $_SERVER['REQUEST_METHOD'];

        header('Content-Type: application/json; charset=utf-8');
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');

        if ($method === 'OPTIONS') {
            http_response_code(200);
            exit();
        }

        try {
            $input = null;
            if (in_array($method, ['POST', 'PATCH'], true)) {
                $rawInput = file_get_contents('php://input');
                $input = json_decode($rawInput, true);
                if (json_last_error() !== JSON_ERROR_NONE) {
                    throw new \Exception("JSON inválido: " . json_last_error_msg());
                }
            }

            switch ($method) {
                case 'GET':
                    $this->handleGet();
                    break;
                case 'POST':
                    $this->handlePost($input);
                    break;
                case 'PATCH':
                    $this->handlePatch($input);
                    break;
                case 'DELETE':
                    $this->handleDelete();
                    break;
                default:
                    $this->jsonResponse([
                        'success' => false,
                        'message' => 'Método no permitido'
                    ], 405);
            }
        } catch (\Exception $e) {
            $this->jsonResponse([
                'success' => false,
                'message' => $e->getMessage()
            ], 400);
        }
    }

    private function handleGet() {
        $registros = isset($_GET['registros']) ? trim((string)$_GET['registros']) : '';
        if ($registros === '1') {
            $colab = $this->colaboradorDesdeToken();
            if (!$colab) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'No autorizado. Inicia sesión como colaborador.',
                ], 401);
                return;
            }
            $nombreMesero = trim((string)($colab['nombre'] ?? '')) . ' ' . trim((string)($colab['apellido'] ?? ''));
            $nombreMesero = trim(preg_replace('/\s+/', ' ', $nombreMesero));
            $pedidos = $this->model->getFinalizadosPorNombreMesero($nombreMesero);
            $this->jsonResponse([
                'success' => true,
                'data' => $pedidos,
            ]);
            return;
        }

        $colab = $this->colaboradorDesdeToken();
        if ($colab && $this->esRepartidor($colab) && !$this->esManager($colab)) {
            $idColaborador = (int)($colab['id_colaborador'] ?? 0);
            $pedidos = $this->model->getActivosPorRepartidor($idColaborador);
        } else {
            $pedidos = $this->model->getActivos();
        }
        $this->jsonResponse([
            'success' => true,
            'data' => $pedidos
        ]);
    }

    private function handlePost($input) {
        if (!$input) {
            throw new \Exception("Datos requeridos");
        }
        $colab = $this->colaboradorDesdeToken();
        $this->rechazarRepartidorSolo($colab);
        $result = $this->model->create($input);
        $this->jsonResponse($result, 201);
    }

    private function handlePatch($input) {
        if (!$input) {
            throw new \Exception("Datos requeridos");
        }
        $idPedido = (int)($input['id_pedido'] ?? 0);
        $accion = isset($input['accion']) ? trim((string)$input['accion']) : '';
        $colab = $this->colaboradorDesdeToken();

        if ($accion === 'finalizar') {
            $this->assertRepartidorPuedeAccederPedido($colab, $idPedido);
            $tieneNota = filter_var($input['tiene_nota'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $result = $this->model->finalizar($idPedido, $tieneNota);
            $this->jsonResponse($result);
            return;
        }
        $this->rechazarRepartidorSolo($colab);

        if ($accion === 'envio') {
            $payload = array_merge($input, ['id_pedido' => $idPedido]);
            $result = $this->model->updateDatosEnvio($payload);
            $this->jsonResponse($result);
            return;
        }
        if ($accion === 'metodo_pago') {
            $payload = array_merge($input, ['id_pedido' => $idPedido]);
            $result = $this->model->updateMetodoPago($payload);
            $this->jsonResponse($result);
            return;
        }
        if ($accion === 'pagos_divididos') {
            $payload = array_merge($input, ['id_pedido' => $idPedido]);
            $result = $this->model->updatePagosDivididos($payload);
            $this->jsonResponse($result);
            return;
        }
        if ($accion === 'envio_finalizado') {
            if (!$colab) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'No autorizado. Inicia sesión como colaborador.',
                ], 401);
                return;
            }
            if (!$this->esManager($colab)) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'Solo gerentes pueden corregir envío en pedidos finalizados.',
                ], 403);
                return;
            }
            $payload = array_merge($input, ['id_pedido' => $idPedido]);
            $result = $this->model->updateDatosEnvioPedidoFinalizado($payload);
            $this->jsonResponse($result);
            return;
        }
        if ($accion === 'corregir_corte' || $accion === 'corregir_nota') {
            if (!$colab) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'No autorizado. Inicia sesión como colaborador.',
                ], 401);
                return;
            }
            if (!$this->esManager($colab)) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'Solo gerentes pueden corregir pedidos en el corte.',
                ], 403);
                return;
            }
            $payload = array_merge($input, ['id_pedido' => $idPedido]);
            $result = $this->model->corregirPedidoDesdeCorte($payload);
            $this->jsonResponse($result);
            return;
        }
        throw new \Exception("Acción no válida");
    }

    private function handleDelete() {
        $colab = $this->colaboradorDesdeToken();
        $this->rechazarRepartidorSolo($colab);
        $idPedido = isset($_GET['id_pedido']) ? (int)$_GET['id_pedido'] : 0;
        $result = $this->model->eliminar($idPedido);
        $this->jsonResponse($result);
    }

    private function jsonResponse($data, $statusCode = 200) {
        http_response_code($statusCode);
        echo json_encode($data, JSON_UNESCAPED_UNICODE);
    }
}
