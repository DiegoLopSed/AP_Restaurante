<?php
/**
 * Genera una URL prefirmada para subir imagen de producto a S3.
 *
 * Flujo:
 * - Frontend pide presign con { id_producto, filename, content_type }
 * - Backend responde { uploadUrl, publicUrl, key }
 * - Frontend sube (PUT) directo a S3 usando uploadUrl
 * - Frontend guarda publicUrl en productos.imagen_url vía PUT /productos.php
 */

set_error_handler(function($errno, $errstr, $errfile, $errline) {
    throw new ErrorException($errstr, 0, $errno, $errfile, $errline);
});

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
ini_set('log_errors', 1);

ob_start();

try {
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(200);
        exit();
    }

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'Método no permitido'], JSON_UNESCAPED_UNICODE);
        exit();
    }

    $input = json_decode(file_get_contents('php://input'), true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new Exception("JSON inválido: " . json_last_error_msg());
    }

    $idProducto = (int)($input['id_producto'] ?? 0);
    $filename = trim((string)($input['filename'] ?? ''));
    $contentType = trim((string)($input['content_type'] ?? ''));

    if ($idProducto <= 0) {
        throw new Exception('id_producto es requerido');
    }
    if ($filename === '') {
        throw new Exception('filename es requerido');
    }
    if ($contentType === '' || stripos($contentType, 'image/') !== 0) {
        throw new Exception('content_type inválido (debe ser image/*)');
    }

    // Cargar AWS SDK y variables de entorno (.env si existe)
    $autoloadPath = __DIR__ . '/../../vendor/autoload.php';
    if (!file_exists($autoloadPath)) {
        throw new Exception('Dependencias no instaladas (vendor/autoload.php no encontrado)');
    }
    require_once $autoloadPath;

    if (class_exists(\Dotenv\Dotenv::class)) {
        $envPath = __DIR__ . '/../..';
        if (file_exists($envPath . '/.env')) {
            $dotenv = \Dotenv\Dotenv::createImmutable($envPath);
            $dotenv->safeLoad();
        }
    }

    // Leer env de forma compatible con phpdotenv (usa $_ENV / $_SERVER / getenv)
    $envValue = function (string $key, string $default = ''): string {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);
        if ($value === false || $value === null || $value === '') return $default;
        return (string)$value;
    };

    $region = $envValue('AWS_REGION', '');
    $bucket = $envValue('AWS_S3_BUCKET', '');
    $accessKey = $envValue('AWS_ACCESS_KEY_ID', '');
    $secretKey = $envValue('AWS_SECRET_ACCESS_KEY', '');
    $publicBase = $envValue('AWS_S3_PUBLIC_BASE_URL', '');
    $prefix = $envValue('AWS_S3_PREFIX', 'productos');

    if ($region === '' || $bucket === '' || $accessKey === '' || $secretKey === '') {
        throw new Exception('Falta configuración AWS (AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)');
    }

    // Normalizar nombre de archivo y extensión
    $safeName = preg_replace('/[^a-zA-Z0-9._-]+/', '-', $filename);
    $safeName = trim($safeName, '-');
    if ($safeName === '') {
        $safeName = 'imagen';
    }

    $ext = '';
    $dotPos = strrpos($safeName, '.');
    if ($dotPos !== false) {
        $ext = substr($safeName, $dotPos);
    }
    if ($ext === '' || strlen($ext) > 10) {
        // fallback por content-type
        $ext = match ($contentType) {
            'image/png' => '.png',
            'image/webp' => '.webp',
            'image/gif' => '.gif',
            default => '.jpg',
        };
    }

    $ts = gmdate('Ymd-His');
    $rand = bin2hex(random_bytes(6));
    $key = rtrim($prefix, '/') . "/{$idProducto}/{$ts}-{$rand}{$ext}";

    $s3 = new Aws\S3\S3Client([
        'version' => 'latest',
        'region'  => $region,
        'credentials' => [
            'key'    => $accessKey,
            'secret' => $secretKey,
        ],
    ]);

    $cmd = $s3->getCommand('PutObject', [
        'Bucket' => $bucket,
        'Key' => $key,
        'ContentType' => $contentType,
        // Importante: si quieres que la URL sea pública sin CloudFront, necesitas permisos/ACL o policy del bucket.
        // 'ACL' => 'public-read',
    ]);

    $request = $s3->createPresignedRequest($cmd, '+10 minutes');
    $uploadUrl = (string)$request->getUri();

    // URL pública: o se arma con base custom (CloudFront / public bucket) o con URL estándar
    if ($publicBase !== '') {
        $publicBase = rtrim($publicBase, '/');
        $publicUrl = $publicBase . '/' . $key;
    } else {
        $publicUrl = "https://{$bucket}.s3.{$region}.amazonaws.com/{$key}";
    }

    ob_clean();
    echo json_encode([
        'success' => true,
        'data' => [
            'key' => $key,
            'uploadUrl' => $uploadUrl,
            'publicUrl' => $publicUrl,
        ],
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if (ob_get_level()) {
        ob_clean();
    }
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => false,
        'message' => 'Error: ' . $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}

if (ob_get_level()) {
    ob_end_flush();
}

