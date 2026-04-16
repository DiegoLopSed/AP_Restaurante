<?php
/**
 * Modelo Pedido
 * Maneja operaciones de base de datos para la tabla pedido
 */

namespace App\Models;

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/Colaborador.php';
require_once __DIR__ . '/PedidoProducto.php';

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
            return $stmt->fetchAll();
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
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.id_pedido = :id_pedido AND p.status = 0
                    LIMIT 1";
            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            $row = $stmt->fetch();
            return $row ?: null;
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
                           TRIM(CONCAT(COALESCE(rep.nombre, ''), ' ', COALESCE(rep.apellido, ''))) AS nombre_repartidor
                    FROM pedido p
                    LEFT JOIN metodo_pago m ON m.id_metodo_pago = p.id_metodo_pago
                    LEFT JOIN colaboradores rep ON rep.id_colaborador = p.id_colaborador_repartidor
                    WHERE p.status = 0
                    ORDER BY p.fecha DESC, p.hora_entrada DESC";
            $stmt = $this->db->query($sql);
            return $stmt->fetchAll();
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener pedidos activos: " . $e->getMessage());
        }
    }

    /**
     * Marca pedido como finalizado (status = 1) y registra hora de salida
     */
    public function finalizar(int $idPedido): array {
        try {
            if ($idPedido <= 0) {
                throw new \Exception("Pedido no válido");
            }
            $now = date('Y-m-d H:i:s');
            $stmt = $this->db->prepare(
                "UPDATE pedido SET status = 1, hora_salida = :hora_salida WHERE id_pedido = :id_pedido AND status = 0"
            );
            $stmt->bindValue(':hora_salida', $now, \PDO::PARAM_STR);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                throw new \Exception("Pedido no encontrado o ya finalizado");
            }
            return [
                'success' => true,
                'message' => 'Pedido finalizado',
                'data' => ['id_pedido' => $idPedido],
            ];
        } catch (\PDOException $e) {
            throw new \Exception("Error al finalizar pedido: " . $e->getMessage());
        }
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

            return [
                'success' => true,
                'message' => 'Pedido creado exitosamente',
                'data' => [
                    'id_pedido' => $idPedido,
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
                 WHERE id_pedido = :id_pedido AND status = 1'
            );
            $stmt->bindValue(':id_colaborador_repartidor', $idColabRep, $idColabRep === null ? \PDO::PARAM_NULL : \PDO::PARAM_INT);
            $stmt->bindValue(':costo_envio', $costoEnvio);
            $stmt->bindValue(':id_pedido', $idPedido, \PDO::PARAM_INT);
            $stmt->execute();
            if ($stmt->rowCount() === 0) {
                throw new \Exception('Pedido no encontrado o no está finalizado');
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
}

