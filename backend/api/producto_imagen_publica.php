<?php
/**
 * Sirve la foto de un producto para la carta pública.
 * Las URLs de S3 del restaurante no son públicas; este endpoint las lee con las credenciales del servidor.
 */

require_once __DIR__ . '/../config/database.php';

$id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
if ($id <= 0) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'message' => 'ID inválido'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $db = getDB();
    $stmt = $db->prepare('SELECT imagen_url, imagen FROM productos WHERE id_producto = :id AND estatus = 1');
    $stmt->bindValue(':id', $id, PDO::PARAM_INT);
    $stmt->execute();
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        http_response_code(404);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'message' => 'Imagen no encontrada'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $imagenUrl = trim((string)($row['imagen_url'] ?? ''));
    if ($imagenUrl !== '') {
        servirDesdeS3($imagenUrl);
        exit;
    }

    $binary = $row['imagen'] ?? null;
    if ($binary === null || $binary === '') {
        http_response_code(404);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'message' => 'Imagen no encontrada'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $mime = 'image/jpeg';
    if (strncmp($binary, "\x89PNG", 4) === 0) {
        $mime = 'image/png';
    } elseif (strncmp($binary, 'GIF8', 4) === 0) {
        $mime = 'image/gif';
    } elseif (strncmp($binary, 'RIFF', 4) === 0) {
        $mime = 'image/webp';
    }

    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=86400');
    header('Content-Length: ' . strlen($binary));
    echo $binary;
} catch (Throwable $e) {
    if (!headers_sent()) {
        http_response_code(404);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['success' => false, 'message' => 'Imagen no disponible'], JSON_UNESCAPED_UNICODE);
}

function servirDesdeS3(string $imagenUrl): void
{
    $autoloadPath = __DIR__ . '/../../vendor/autoload.php';
    if (!file_exists($autoloadPath)) {
        throw new RuntimeException('Dependencias no instaladas');
    }
    require_once $autoloadPath;

    if (class_exists(\Dotenv\Dotenv::class)) {
        $envPath = __DIR__ . '/../..';
        if (file_exists($envPath . '/.env')) {
            $dotenv = \Dotenv\Dotenv::createImmutable($envPath);
            $dotenv->safeLoad();
        }
    }

    $envValue = function (string $key, string $default = ''): string {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);
        if ($value === false || $value === null || $value === '') {
            return $default;
        }
        return (string)$value;
    };

    $region = $envValue('AWS_REGION');
    $bucket = $envValue('AWS_S3_BUCKET');
    $accessKey = $envValue('AWS_ACCESS_KEY_ID');
    $secretKey = $envValue('AWS_SECRET_ACCESS_KEY');
    $prefix = trim($envValue('AWS_S3_PREFIX', 'productos'), '/');

    if ($region === '' || $bucket === '' || $accessKey === '' || $secretKey === '') {
        throw new RuntimeException('Falta configuración AWS');
    }

    $path = parse_url($imagenUrl, PHP_URL_PATH);
    $key = rawurldecode(ltrim((string)$path, '/'));
    if ($key === '' || str_contains($key, '..') || !str_starts_with($key, $prefix . '/')) {
        throw new RuntimeException('Ruta de imagen no permitida');
    }

    $s3 = new Aws\S3\S3Client([
        'version' => 'latest',
        'region' => $region,
        'credentials' => [
            'key' => $accessKey,
            'secret' => $secretKey,
        ],
    ]);

    $result = $s3->getObject([
        'Bucket' => $bucket,
        'Key' => $key,
    ]);

    $contentType = (string)($result['ContentType'] ?? 'image/jpeg');
    if (!str_starts_with($contentType, 'image/')) {
        $contentType = 'image/jpeg';
    }

    header('Content-Type: ' . $contentType);
    header('Cache-Control: public, max-age=86400');
    $length = $result['ContentLength'] ?? null;
    if ($length !== null) {
        header('Content-Length: ' . (int)$length);
    }
    echo $result['Body'];
}
