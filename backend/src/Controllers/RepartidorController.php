<?php
/**
 * API de repartidores (colaboradores con es_repartidor=1; listado para asignar envíos)
 */

namespace App\Controllers;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../Models/Colaborador.php';

class RepartidorController {
    private $model;

    public function __construct() {
        $this->model = new \App\Models\Colaborador();
    }

    public function handleRequest(): void {
        if (ob_get_level()) {
            ob_clean();
        }

        $method = $_SERVER['REQUEST_METHOD'];

        header('Content-Type: application/json; charset=utf-8');
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');

        if ($method === 'OPTIONS') {
            http_response_code(200);
            exit();
        }

        try {
            if ($method !== 'GET') {
                $this->jsonResponse(['success' => false, 'message' => 'Método no permitido'], 405);
                return;
            }
            $rows = $this->model->getRepartidoresParaEnvio();
            $this->jsonResponse(['success' => true, 'data' => $rows]);
        } catch (\Exception $e) {
            $this->jsonResponse(['success' => false, 'message' => $e->getMessage()], 400);
        }
    }

    private function jsonResponse(array $data, int $statusCode = 200): void {
        http_response_code($statusCode);
        echo json_encode($data, JSON_UNESCAPED_UNICODE);
    }
}
