<?php
/**
 * Cambio de contraseña para colaboradores autenticados (Bearer token de login).
 */

namespace App\Controllers;

require_once __DIR__ . '/../../config/database.php';

class ColaboradorPasswordController {

    private function getBearerToken(): ?string {
        $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if ($h !== '' && preg_match('/Bearer\s+(\S+)/i', $h, $m)) {
            return trim($m[1]);
        }
        return null;
    }

    /**
     * @return array{id_colaborador:int, correo:string, pass:string}|null
     */
    private function colaboradorAutenticadoDesdeToken(): ?array {
        $token = $this->getBearerToken();
        if ($token === null || $token === '') {
            return null;
        }
        $raw = base64_decode($token, true);
        if ($raw === false || $raw === '') {
            return null;
        }
        if (strpos($raw, 'cliente:') === 0) {
            return null;
        }
        $parts = explode(':', $raw, 3);
        if (count($parts) < 2) {
            return null;
        }
        $id = (int) $parts[0];
        $correoToken = $parts[1];
        if ($id <= 0 || $correoToken === '') {
            return null;
        }

        $db = getDB();
        $stmt = $db->prepare(
            'SELECT id_colaborador, correo, pass FROM colaboradores WHERE id_colaborador = ?'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch(\PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }
        if (strtolower((string) $row['correo']) !== strtolower($correoToken)) {
            return null;
        }
        return $row;
    }

    public function handleRequest() {
        if (ob_get_level()) {
            ob_clean();
        }

        $method = $_SERVER['REQUEST_METHOD'];

        header('Content-Type: application/json; charset=utf-8');
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');

        if ($method === 'OPTIONS') {
            http_response_code(200);
            exit();
        }

        try {
            if ($method !== 'POST') {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'Método no permitido. Use POST.',
                ], 405);
                return;
            }

            $rawInput = file_get_contents('php://input');
            $input = json_decode($rawInput, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                throw new \Exception('JSON inválido: ' . json_last_error_msg());
            }

            $col = $this->colaboradorAutenticadoDesdeToken();
            if ($col === null) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'No autorizado. Inicie sesión como colaborador.',
                ], 401);
                return;
            }

            $actual = $input['contrasena_actual'] ?? '';
            $nueva = $input['contrasena_nueva'] ?? '';

            if ($actual === '' || $nueva === '') {
                throw new \Exception('La contraseña actual y la nueva contraseña son requeridas');
            }
            if (strlen($nueva) < 8) {
                throw new \Exception('La nueva contraseña debe tener al menos 8 caracteres');
            }
            if ($actual === $nueva) {
                throw new \Exception('La nueva contraseña debe ser distinta a la actual');
            }

            if (!password_verify($actual, $col['pass'])) {
                $this->jsonResponse([
                    'success' => false,
                    'message' => 'La contraseña actual no es correcta',
                ], 400);
                return;
            }

            $hash = password_hash($nueva, PASSWORD_DEFAULT);
            if ($hash === false) {
                throw new \Exception('Error al procesar la nueva contraseña');
            }

            $db = getDB();
            $stmt = $db->prepare(
                'UPDATE colaboradores SET pass = ? WHERE id_colaborador = ?'
            );
            $stmt->execute([$hash, $col['id_colaborador']]);

            $this->jsonResponse([
                'success' => true,
                'message' => 'Contraseña actualizada correctamente',
            ], 200);
        } catch (\PDOException $e) {
            $this->jsonResponse([
                'success' => false,
                'message' => 'Error de base de datos: ' . $e->getMessage(),
            ], 500);
        } catch (\Exception $e) {
            $this->jsonResponse([
                'success' => false,
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    private function jsonResponse($data, $statusCode = 200) {
        http_response_code($statusCode);
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    }
}
