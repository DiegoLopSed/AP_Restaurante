<?php
/**
 * Utilidades de autenticación para colaboradores (token Bearer).
 */

namespace App\Helpers;

require_once __DIR__ . '/../Models/Colaborador.php';

class ColaboradorAuth {
    public static function getBearerToken(): ?string {
        $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if ($h !== '' && preg_match('/Bearer\s+(\S+)/i', $h, $m)) {
            return trim($m[1]);
        }
        return null;
    }

    /**
     * Resuelve colaborador autenticado por token (formato id:correo:timestamp en base64).
     * No aplica a tokens de cliente.
     */
    public static function colaboradorDesdeToken(): ?array {
        $token = self::getBearerToken();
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
        $id = (int)$parts[0];
        if ($id <= 0) {
            return null;
        }
        $col = new \App\Models\Colaborador();
        return $col->getById($id);
    }

    public static function esManager(array $colab): bool {
        $pos = strtolower((string)($colab['posicion'] ?? ''));
        return strpos($pos, 'gerente') !== false || strpos($pos, 'admin') !== false;
    }

    public static function esRepartidor(array $colab): bool {
        if ((int)($colab['es_repartidor'] ?? 0) === 1) {
            return true;
        }
        $pos = strtolower((string)($colab['posicion'] ?? ''));
        return strpos($pos, 'repartidor') !== false;
    }

    /** Repartidor sin rol de gerente/admin. */
    public static function esRepartidorSolo(?array $colab): bool {
        return $colab !== null && self::esRepartidor($colab) && !self::esManager($colab);
    }
}
