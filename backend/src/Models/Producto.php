<?php
/**
 * Modelo Producto
 * Maneja operaciones de base de datos para la tabla productos
 */

namespace App\Models;

require_once __DIR__ . '/../../config/database.php';

class Producto {
    private $db;

    public function __construct() {
        $this->db = getDB();
    }

    /**
     * Obtener todos los productos con nombre de categoría
     */
    public function getAll(): array {
        try {
            $sql = "SELECT p.*, c.nombre AS categoria_nombre
                    FROM productos p
                    INNER JOIN categoria c ON p.id_categoria = c.id_categoria
                    ORDER BY p.nombre ASC";
            $stmt = $this->db->query($sql);
            return $stmt->fetchAll();
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener productos: " . $e->getMessage());
        }
    }

    /**
     * Productos activos en orden aleatorio (p. ej. destacados en home).
     */
    public function getRandomActive(int $limit = 3): array {
        $limit = max(1, min(50, $limit));
        try {
            $sql = "SELECT p.*, c.nombre AS categoria_nombre
                    FROM productos p
                    INNER JOIN categoria c ON p.id_categoria = c.id_categoria
                    WHERE p.estatus = 1
                    ORDER BY RAND()
                    LIMIT " . $limit;
            $stmt = $this->db->query($sql);
            return $stmt->fetchAll();
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener productos aleatorios: " . $e->getMessage());
        }
    }

    /**
     * Obtener un producto por ID
     */
    public function getById(int $id): ?array {
        try {
            $sql = "SELECT p.*, c.nombre AS categoria_nombre
                    FROM productos p
                    INNER JOIN categoria c ON p.id_categoria = c.id_categoria
                    WHERE p.id_producto = :id";
            $stmt = $this->db->prepare($sql);
            $stmt->bindValue(':id', $id, \PDO::PARAM_INT);
            $stmt->execute();
            $row = $stmt->fetch();

            if (!$row) {
                return null;
            }

            // Obtener insumos asociados vía lista / lista_insumo
            if (!empty($row['id_lista'])) {
                $sqlInsumos = "SELECT li.id_insumo, li.cantidad, li.unidad_medida, i.nombre AS insumo_nombre
                               FROM lista_insumo li
                               INNER JOIN insumo i ON li.id_insumo = i.id_insumo
                               WHERE li.id_lista = :id_lista
                               ORDER BY i.nombre ASC";
                $stmtInsumos = $this->db->prepare($sqlInsumos);
                $stmtInsumos->bindValue(':id_lista', $row['id_lista'], \PDO::PARAM_INT);
                $stmtInsumos->execute();
                $row['insumos'] = $stmtInsumos->fetchAll();
            } else {
                $row['insumos'] = [];
            }

            // Obtener lista de ingredientes del producto
            $sqlIngredientes = "SELECT pi.id_ingrediente,
                                       ins.id_insumo,
                                       pi.cantidad,
                                       pi.unidad_medida,
                                       ing.nombre AS ingrediente_nombre,
                                       ins.nombre AS insumo_nombre
                                FROM producto_ingrediente pi
                                INNER JOIN ingrediente ing ON pi.id_ingrediente = ing.id_ingrediente
                                INNER JOIN insumo ins ON ing.id_insumo = ins.id_insumo
                                WHERE pi.id_producto = :id_producto
                                ORDER BY ing.nombre ASC";
            $stmtIng = $this->db->prepare($sqlIngredientes);
            $stmtIng->bindValue(':id_producto', $id, \PDO::PARAM_INT);
            $stmtIng->execute();
            $row['ingredientes'] = $stmtIng->fetchAll();

            return $row;
        } catch (\PDOException $e) {
            throw new \Exception("Error al obtener producto: " . $e->getMessage());
        }
    }

    /**
     * Actualizar datos básicos de un producto (nombre, precio, imagen_url, estatus)
     *
     * Estructura esperada de $data:
     * - id_producto (int, requerido)
     * - nombre (string, opcional)
     * - precio (float, opcional)
     * - imagen_url (string|null, opcional)
     * - estatus (int, opcional)
     */
    public function updateBasic(array $data): array {
        $idProducto = (int)($data['id_producto'] ?? 0);
        if ($idProducto <= 0) {
            throw new \Exception("id_producto inválido");
        }

        $fields = [];
        $params = [':id_producto' => $idProducto];

        if (array_key_exists('nombre', $data)) {
            $nombre = trim((string)$data['nombre']);
            if ($nombre === '' || strlen($nombre) < 2) {
                throw new \Exception("El nombre es requerido y debe tener al menos 2 caracteres");
            }
            if (strlen($nombre) > 255) {
                $nombre = substr($nombre, 0, 255);
            }
            $fields[] = 'nombre = :nombre';
            $params[':nombre'] = $nombre;
        }

        if (array_key_exists('precio', $data)) {
            $precio = isset($data['precio']) ? (float)$data['precio'] : 0.0;
            if ($precio <= 0) {
                throw new \Exception("El precio debe ser mayor a 0");
            }
            $fields[] = 'precio = :precio';
            $params[':precio'] = $precio;
        }

        if (array_key_exists('imagen_url', $data)) {
            $imagenUrl = $data['imagen_url'];
            if ($imagenUrl !== null) {
                $imagenUrl = trim((string)$imagenUrl);
                if (strlen($imagenUrl) > 500) {
                    $imagenUrl = substr($imagenUrl, 0, 500);
                }
            }
            $fields[] = 'imagen_url = :imagen_url';
            $params[':imagen_url'] = $imagenUrl;
        }

        if (array_key_exists('estatus', $data)) {
            $estatus = (int)$data['estatus'];
            $fields[] = 'estatus = :estatus';
            $params[':estatus'] = $estatus;
        }

        if (empty($fields)) {
            throw new \Exception("No se proporcionaron campos para actualizar");
        }

        try {
            $sql = "UPDATE productos
                    SET " . implode(', ', $fields) . "
                    WHERE id_producto = :id_producto";
            $stmt = $this->db->prepare($sql);
            foreach ($params as $key => $value) {
                $stmt->bindValue($key, $value);
            }
            $stmt->execute();

            return [
                'success' => true,
                'message' => 'Producto actualizado correctamente',
            ];
        } catch (\PDOException $e) {
            throw new \Exception("Error al actualizar producto: " . $e->getMessage());
        }
    }

    /**
     * Actualiza insumos/ingredientes (cantidades y unidad) de un producto.
     * También puede actualizar campos básicos si vienen en el payload.
     *
     * Espera:
     * - id_producto (int, requerido)
     * - insumos: [{ id_insumo:int, cantidad:float, unidad_medida?:string|null }, ...] (requerido, >=1)
     * - (opcionales) nombre, precio, imagen_url, estatus, descripcion, id_categoria
     */
    public function updateWithInsumos(array $data): array {
        $idProducto = (int)($data['id_producto'] ?? 0);
        if ($idProducto <= 0) {
            throw new \Exception("id_producto inválido");
        }

        $insumos = isset($data['insumos']) && is_array($data['insumos']) ? $data['insumos'] : [];
        if (count($insumos) === 0) {
            throw new \Exception('Debe proporcionar al menos un insumo');
        }

        try {
            $this->db->beginTransaction();

            // 1) Obtener id_lista del producto; si no existe, crear lista y asignarla.
            $stmtGet = $this->db->prepare('SELECT id_lista FROM productos WHERE id_producto = :id_producto LIMIT 1');
            $stmtGet->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
            $stmtGet->execute();
            $row = $stmtGet->fetch();
            if (!$row) {
                throw new \Exception('Producto no encontrado');
            }
            $idLista = isset($row['id_lista']) ? (int)$row['id_lista'] : 0;
            if ($idLista <= 0) {
                $stmtLista = $this->db->prepare('INSERT INTO lista () VALUES ()');
                $stmtLista->execute();
                $idLista = (int)$this->db->lastInsertId();

                $stmtSetLista = $this->db->prepare('UPDATE productos SET id_lista = :id_lista WHERE id_producto = :id_producto');
                $stmtSetLista->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
                $stmtSetLista->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                $stmtSetLista->execute();

                $stmtLP = $this->db->prepare('INSERT INTO lista_producto (id_lista, id_producto) VALUES (:id_lista, :id_producto)');
                $stmtLP->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
                $stmtLP->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                $stmtLP->execute();
            }

            // 2) Actualizar campos básicos opcionales (incluye descripcion/categoria).
            $fields = [];
            $params = [':id_producto' => $idProducto];

            if (array_key_exists('id_categoria', $data)) {
                $idCategoria = (int)$data['id_categoria'];
                if ($idCategoria <= 0) {
                    throw new \Exception('id_categoria inválido');
                }
                $fields[] = 'id_categoria = :id_categoria';
                $params[':id_categoria'] = $idCategoria;
            }
            if (array_key_exists('nombre', $data)) {
                $nombre = trim((string)$data['nombre']);
                if ($nombre === '' || strlen($nombre) < 2) {
                    throw new \Exception("El nombre es requerido y debe tener al menos 2 caracteres");
                }
                if (strlen($nombre) > 255) $nombre = substr($nombre, 0, 255);
                $fields[] = 'nombre = :nombre';
                $params[':nombre'] = $nombre;
            }
            if (array_key_exists('descripcion', $data)) {
                $descripcion = $data['descripcion'];
                $descripcion = $descripcion !== null ? trim((string)$descripcion) : null;
                if ($descripcion !== null && strlen($descripcion) > 1000) {
                    $descripcion = substr($descripcion, 0, 1000);
                }
                $fields[] = 'descripcion = :descripcion';
                $params[':descripcion'] = $descripcion;
            }
            if (array_key_exists('precio', $data)) {
                $precio = isset($data['precio']) ? (float)$data['precio'] : 0.0;
                if ($precio <= 0) throw new \Exception("El precio debe ser mayor a 0");
                $fields[] = 'precio = :precio';
                $params[':precio'] = $precio;
            }
            if (array_key_exists('imagen_url', $data)) {
                $imagenUrl = $data['imagen_url'];
                if ($imagenUrl !== null) {
                    $imagenUrl = trim((string)$imagenUrl);
                    if (strlen($imagenUrl) > 500) $imagenUrl = substr($imagenUrl, 0, 500);
                }
                $fields[] = 'imagen_url = :imagen_url';
                $params[':imagen_url'] = $imagenUrl;
            }
            if (array_key_exists('estatus', $data)) {
                $fields[] = 'estatus = :estatus';
                $params[':estatus'] = (int)$data['estatus'];
            }

            if (!empty($fields)) {
                $sqlUp = "UPDATE productos SET " . implode(', ', $fields) . " WHERE id_producto = :id_producto";
                $stmtUp = $this->db->prepare($sqlUp);
                foreach ($params as $k => $v) {
                    if ($k === ':descripcion' || $k === ':imagen_url') {
                        $stmtUp->bindValue($k, $v, $v === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                    } else {
                        $stmtUp->bindValue($k, $v);
                    }
                }
                $stmtUp->execute();
            }

            // 3) Reemplazar insumos en lista_insumo y producto_ingrediente
            $stmtDelLI = $this->db->prepare('DELETE FROM lista_insumo WHERE id_lista = :id_lista');
            $stmtDelLI->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
            $stmtDelLI->execute();

            $stmtDelPI = $this->db->prepare('DELETE FROM producto_ingrediente WHERE id_producto = :id_producto');
            $stmtDelPI->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
            $stmtDelPI->execute();

            $stmtListaInsumo = $this->db->prepare(
                "INSERT INTO lista_insumo (id_lista, id_insumo, cantidad, unidad_medida)
                 VALUES (:id_lista, :id_insumo, :cantidad, :unidad_medida)"
            );
            $stmtSelectIngrediente = $this->db->prepare(
                "SELECT id_ingrediente FROM ingrediente WHERE id_insumo = :id_insumo"
            );
            $stmtInsertIngrediente = $this->db->prepare(
                "INSERT INTO ingrediente (id_insumo, nombre) VALUES (:id_insumo, :nombre)"
            );
            $stmtProductoIngrediente = $this->db->prepare(
                "INSERT INTO producto_ingrediente (id_producto, id_ingrediente, cantidad, unidad_medida)
                 VALUES (:id_producto, :id_ingrediente, :cantidad, :unidad_medida)"
            );

            foreach ($insumos as $insumo) {
                $idInsumo = (int)($insumo['id_insumo'] ?? 0);
                if ($idInsumo <= 0) continue;
                $cantidad = isset($insumo['cantidad']) ? (float)$insumo['cantidad'] : 1.0;
                if ($cantidad <= 0) $cantidad = 1.0;
                $unidad = isset($insumo['unidad_medida']) ? trim((string)$insumo['unidad_medida']) : null;
                if ($unidad !== null && $unidad === '') $unidad = null;
                if ($unidad !== null && strlen($unidad) > 50) $unidad = substr($unidad, 0, 50);

                $stmtListaInsumo->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
                $stmtListaInsumo->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                $stmtListaInsumo->bindValue(':cantidad', $cantidad);
                $stmtListaInsumo->bindValue(':unidad_medida', $unidad, $unidad === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                $stmtListaInsumo->execute();

                $stmtSelectIngrediente->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                $stmtSelectIngrediente->execute();
                $rowIng = $stmtSelectIngrediente->fetch();
                if ($rowIng && isset($rowIng['id_ingrediente'])) {
                    $idIngrediente = (int)$rowIng['id_ingrediente'];
                } else {
                    $stmtNombreInsumo = $this->db->prepare("SELECT nombre FROM insumo WHERE id_insumo = :id_insumo");
                    $stmtNombreInsumo->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                    $stmtNombreInsumo->execute();
                    $rowNombre = $stmtNombreInsumo->fetch();
                    $nombreIngrediente = $rowNombre['nombre'] ?? ('Insumo #' . $idInsumo);

                    $stmtInsertIngrediente->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                    $stmtInsertIngrediente->bindValue(':nombre', $nombreIngrediente, \PDO::PARAM_STR);
                    $stmtInsertIngrediente->execute();
                    $idIngrediente = (int)$this->db->lastInsertId();
                }

                $stmtProductoIngrediente->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                $stmtProductoIngrediente->bindValue(':id_ingrediente', $idIngrediente, \PDO::PARAM_INT);
                $stmtProductoIngrediente->bindValue(':cantidad', $cantidad);
                $stmtProductoIngrediente->bindValue(':unidad_medida', $unidad, $unidad === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                $stmtProductoIngrediente->execute();
            }

            $this->db->commit();

            return [
                'success' => true,
                'message' => 'Producto e ingredientes actualizados correctamente',
            ];
        } catch (\Exception $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw new \Exception('Error al actualizar ingredientes del producto: ' . $e->getMessage());
        }
    }

    /**
     * Crear un nuevo producto con lista de insumos
     *
     * Estructura esperada de $data:
     * - id_categoria (int, requerido)
     * - nombre (string, requerido)
     * - descripcion (string|null)
     * - precio (float, requerido)
     * - estatus (int, opcional, por defecto 1)
     * - insumos: [
     *     { id_insumo: int, cantidad: float, unidad_medida: string|null },
     *     ...
     *   ]
     */
    public function createWithInsumos(array $data): array {
        try {
            $nombre = trim((string)($data['nombre'] ?? ''));
            $idCategoria = (int)($data['id_categoria'] ?? 0);
            $precio = isset($data['precio']) ? (float)$data['precio'] : 0.0;
            $descripcion = isset($data['descripcion']) ? trim((string)$data['descripcion']) : null;
            $estatus = isset($data['estatus']) ? (int)$data['estatus'] : 1;
            $insumos = isset($data['insumos']) && is_array($data['insumos']) ? $data['insumos'] : [];

            if ($idCategoria <= 0) {
                throw new \Exception("La categoría es requerida");
            }
            if ($nombre === '' || strlen($nombre) < 2) {
                throw new \Exception("El nombre es requerido y debe tener al menos 2 caracteres");
            }
            if ($precio <= 0) {
                throw new \Exception("El precio debe ser mayor a 0");
            }

            $this->db->beginTransaction();

            // 1) Crear lista
            $stmt = $this->db->prepare("INSERT INTO lista () VALUES ()");
            $stmt->execute();
            $idLista = (int)$this->db->lastInsertId();

            // 2) Crear producto
            $sqlProducto = "INSERT INTO productos (id_categoria, id_lista, nombre, descripcion, precio, estatus)
                            VALUES (:id_categoria, :id_lista, :nombre, :descripcion, :precio, :estatus)";
            $stmtProd = $this->db->prepare($sqlProducto);
            $stmtProd->bindValue(':id_categoria', $idCategoria, \PDO::PARAM_INT);
            $stmtProd->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);

            // Limitar tamaño de nombre/descripcion por seguridad
            if (strlen($nombre) > 255) {
                $nombre = substr($nombre, 0, 255);
            }
            $stmtProd->bindValue(':nombre', $nombre, \PDO::PARAM_STR);

            if ($descripcion !== null && strlen($descripcion) > 1000) {
                $descripcion = substr($descripcion, 0, 1000);
            }
            $stmtProd->bindValue(':descripcion', $descripcion, $descripcion === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
            $stmtProd->bindValue(':precio', $precio);
            $stmtProd->bindValue(':estatus', $estatus, \PDO::PARAM_INT);
            $stmtProd->execute();

            $idProducto = (int)$this->db->lastInsertId();

            // 3) Insertar insumos en lista_insumo y registrar como lista de ingredientes
            if (!empty($insumos)) {
                $sqlListaInsumo = "INSERT INTO lista_insumo (id_lista, id_insumo, cantidad, unidad_medida)
                                   VALUES (:id_lista, :id_insumo, :cantidad, :unidad_medida)";
                $stmtListaInsumo = $this->db->prepare($sqlListaInsumo);

                // Para ingredientes y producto_ingrediente
                $sqlSelectIngrediente = "SELECT id_ingrediente FROM ingrediente WHERE id_insumo = :id_insumo";
                $stmtSelectIngrediente = $this->db->prepare($sqlSelectIngrediente);

                $sqlInsertIngrediente = "INSERT INTO ingrediente (id_insumo, nombre) VALUES (:id_insumo, :nombre)";
                $stmtInsertIngrediente = $this->db->prepare($sqlInsertIngrediente);

                $sqlProductoIngrediente = "INSERT INTO producto_ingrediente (id_producto, id_ingrediente, cantidad, unidad_medida)
                                           VALUES (:id_producto, :id_ingrediente, :cantidad, :unidad_medida)";
                $stmtProductoIngrediente = $this->db->prepare($sqlProductoIngrediente);

                foreach ($insumos as $insumo) {
                    $idInsumo = (int)($insumo['id_insumo'] ?? 0);
                    if ($idInsumo <= 0) {
                        continue;
                    }
                    $cantidad = isset($insumo['cantidad']) ? (float)$insumo['cantidad'] : 1.0;
                    if ($cantidad <= 0) {
                        $cantidad = 1.0;
                    }
                    $unidad = isset($insumo['unidad_medida']) ? trim((string)$insumo['unidad_medida']) : null;
                    if ($unidad !== null && strlen($unidad) > 50) {
                        $unidad = substr($unidad, 0, 50);
                    }

                    // 3a) Guardar en lista_insumo
                    $stmtListaInsumo->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
                    $stmtListaInsumo->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                    $stmtListaInsumo->bindValue(':cantidad', $cantidad);
                    $stmtListaInsumo->bindValue(':unidad_medida', $unidad, $unidad === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                    $stmtListaInsumo->execute();

                    // 3b) Asegurar registro en ingrediente (uno por insumo)
                    $stmtSelectIngrediente->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                    $stmtSelectIngrediente->execute();
                    $rowIngrediente = $stmtSelectIngrediente->fetch();

                    if ($rowIngrediente && isset($rowIngrediente['id_ingrediente'])) {
                        $idIngrediente = (int)$rowIngrediente['id_ingrediente'];
                    } else {
                        // Obtener nombre del insumo para usarlo como nombre del ingrediente
                        $stmtNombreInsumo = $this->db->prepare("SELECT nombre FROM insumo WHERE id_insumo = :id_insumo");
                        $stmtNombreInsumo->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                        $stmtNombreInsumo->execute();
                        $rowNombre = $stmtNombreInsumo->fetch();
                        $nombreIngrediente = $rowNombre['nombre'] ?? ('Insumo #' . $idInsumo);

                        $stmtInsertIngrediente->bindValue(':id_insumo', $idInsumo, \PDO::PARAM_INT);
                        $stmtInsertIngrediente->bindValue(':nombre', $nombreIngrediente, \PDO::PARAM_STR);
                        $stmtInsertIngrediente->execute();
                        $idIngrediente = (int)$this->db->lastInsertId();
                    }

                    // 3c) Registrar relación producto_ingrediente (lista de ingredientes del producto)
                    $stmtProductoIngrediente->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
                    $stmtProductoIngrediente->bindValue(':id_ingrediente', $idIngrediente, \PDO::PARAM_INT);
                    $stmtProductoIngrediente->bindValue(':cantidad', $cantidad);
                    $stmtProductoIngrediente->bindValue(':unidad_medida', $unidad, $unidad === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                    $stmtProductoIngrediente->execute();
                }
            }

            // 4) Relación adicional en lista_producto (opcional, pero útil)
            $sqlListaProducto = "INSERT INTO lista_producto (id_lista, id_producto)
                                 VALUES (:id_lista, :id_producto)";
            $stmtLP = $this->db->prepare($sqlListaProducto);
            $stmtLP->bindValue(':id_lista', $idLista, \PDO::PARAM_INT);
            $stmtLP->bindValue(':id_producto', $idProducto, \PDO::PARAM_INT);
            $stmtLP->execute();

            $this->db->commit();

            return [
                'success' => true,
                'message' => 'Producto creado exitosamente',
                'data' => [
                    'id_producto' => $idProducto,
                    'id_lista' => $idLista,
                ],
            ];
        } catch (\Exception $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw new \Exception("Error al crear producto: " . $e->getMessage());
        }
    }
}

