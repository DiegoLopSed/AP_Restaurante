<?php
/**
 * Modelo PedidoPago — montos por método en pedidos con pago dividido.
 */

namespace App\Models;

require_once __DIR__ . '/../../config/database.php';

class PedidoPago {
    private $db;

    public function __construct() {
        $this->db = getDB();
    }

    /**
     * @param int[] $idsPedido
     * @return array<int, list<array{id_metodo_pago:int,monto:float,nombre_metodo?:string}>>
     */
    public function getGroupedByPedidoIds(array $idsPedido): array {
        $idsPedido = array_values(array_unique(array_filter(array_map('intval', $idsPedido))));
        if ($idsPedido === []) {
            return [];
        }
        $ph = implode(',', array_fill(0, count($idsPedido), '?'));
        $sql = "SELECT pp.id_pedido, pp.id_metodo_pago, pp.monto, m.nombre_metodo
                FROM pedido_pago pp
                LEFT JOIN metodo_pago m ON m.id_metodo_pago = pp.id_metodo_pago
                WHERE pp.id_pedido IN ({$ph})
                ORDER BY pp.id_pedido ASC, pp.id_metodo_pago ASC";
        $stmt = $this->db->prepare($sql);
        foreach ($idsPedido as $i => $id) {
            $stmt->bindValue($i + 1, $id, \PDO::PARAM_INT);
        }
        $stmt->execute();
        $rows = $stmt->fetchAll() ?: [];
        $out = [];
        foreach ($rows as $r) {
            $idPed = (int)$r['id_pedido'];
            if (!isset($out[$idPed])) {
                $out[$idPed] = [];
            }
            $out[$idPed][] = [
                'id_metodo_pago' => (int)$r['id_metodo_pago'],
                'monto' => round((float)$r['monto'], 2),
                'nombre_metodo' => isset($r['nombre_metodo']) ? (string)$r['nombre_metodo'] : null,
            ];
        }
        return $out;
    }

    /**
     * @return list<array{id_metodo_pago:int,monto:float,nombre_metodo?:string}>
     */
    public function getByPedidoId(int $idPedido): array {
        if ($idPedido <= 0) {
            return [];
        }
        return $this->getGroupedByPedidoIds([$idPedido])[$idPedido] ?? [];
    }

    /**
     * @param list<array{id_metodo_pago?:int,monto?:float}> $pagos
     */
    public function replacePagos(int $idPedido, array $pagos, float $totalPedido): void {
        if ($idPedido <= 0) {
            throw new \Exception('Pedido no válido');
        }

        $normalizados = [];
        foreach ($pagos as $p) {
            $idMp = (int)($p['id_metodo_pago'] ?? 0);
            $monto = round((float)($p['monto'] ?? 0), 2);
            if ($idMp <= 0 || $monto <= 0) {
                continue;
            }
            if (!isset($normalizados[$idMp])) {
                $normalizados[$idMp] = 0.0;
            }
            $normalizados[$idMp] += $monto;
        }

        if ($normalizados === []) {
            throw new \Exception('Indica al menos un monto mayor a cero');
        }

        $suma = round(array_sum($normalizados), 2);
        $totalPedido = round($totalPedido, 2);
        if (abs($suma - $totalPedido) > 0.01) {
            throw new \Exception(
                'La suma de los pagos ($' . number_format($suma, 2, '.', '')
                . ') debe coincidir con el total del pedido ($' . number_format($totalPedido, 2, '.', '') . ')'
            );
        }

        foreach (array_keys($normalizados) as $idMp) {
            $chk = $this->db->prepare('SELECT 1 FROM metodo_pago WHERE id_metodo_pago = :id LIMIT 1');
            $chk->bindValue(':id', $idMp, \PDO::PARAM_INT);
            $chk->execute();
            if (!$chk->fetchColumn()) {
                throw new \Exception('Método de pago no válido: ' . $idMp);
            }
        }

        $this->db->beginTransaction();
        try {
            $del = $this->db->prepare('DELETE FROM pedido_pago WHERE id_pedido = :id_pedido');
            $del->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $del->execute();

            $ins = $this->db->prepare(
                'INSERT INTO pedido_pago (id_pedido, id_metodo_pago, monto) VALUES (:id_pedido, :id_metodo_pago, :monto)'
            );
            foreach ($normalizados as $idMp => $monto) {
                $ins->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $ins->bindValue(':id_metodo_pago', $idMp, \PDO::PARAM_INT);
                $ins->bindValue(':monto', $monto);
                $ins->execute();
            }

            $idPrincipal = $this->metodoPrincipalDesdeMontos($normalizados);
            $upd = $this->db->prepare(
                'UPDATE pedido SET pago_dividido = 1, id_metodo_pago = :id_metodo_pago WHERE id_pedido = :id_pedido'
            );
            $upd->bindValue(':id_metodo_pago', $idPrincipal, \PDO::PARAM_INT);
            $upd->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $upd->execute();

            $this->db->commit();
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function setPagoUnico(int $idPedido, int $idMetodoPago, float $totalPedido): void {
        if ($idPedido <= 0 || $idMetodoPago <= 0) {
            throw new \Exception('Datos de pago no válidos');
        }
        $chk = $this->db->prepare('SELECT 1 FROM metodo_pago WHERE id_metodo_pago = :id LIMIT 1');
        $chk->bindValue(':id', $idMetodoPago, \PDO::PARAM_INT);
        $chk->execute();
        if (!$chk->fetchColumn()) {
            throw new \Exception('Método de pago no válido');
        }

        $this->db->beginTransaction();
        try {
            $del = $this->db->prepare('DELETE FROM pedido_pago WHERE id_pedido = :id_pedido');
            $del->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $del->execute();

            $upd = $this->db->prepare(
                'UPDATE pedido SET pago_dividido = 0, id_metodo_pago = :id_metodo_pago WHERE id_pedido = :id_pedido'
            );
            $upd->bindValue(':id_metodo_pago', $idMetodoPago, \PDO::PARAM_INT);
            $upd->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $upd->execute();

            if ($totalPedido > 0) {
                $ins = $this->db->prepare(
                    'INSERT INTO pedido_pago (id_pedido, id_metodo_pago, monto) VALUES (:id_pedido, :id_metodo_pago, :monto)'
                );
                $ins->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
                $ins->bindValue(':id_metodo_pago', $idMetodoPago, \PDO::PARAM_INT);
                $ins->bindValue(':monto', round($totalPedido, 2));
                $ins->execute();
            }

            $this->db->commit();
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    /**
     * Método con mayor monto (desempate por id menor).
     *
     * @param array<int,float> $montosPorMetodo
     */
    private function metodoPrincipalDesdeMontos(array $montosPorMetodo): int {
        $idPrincipal = 1;
        $max = -1.0;
        ksort($montosPorMetodo);
        foreach ($montosPorMetodo as $idMp => $monto) {
            if ($monto > $max) {
                $max = $monto;
                $idPrincipal = (int)$idMp;
            }
        }
        return $idPrincipal;
    }
}
