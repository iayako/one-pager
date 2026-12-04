<?php
declare(strict_types=1);

require_once __DIR__ . '/admin_auth.php';
require_once __DIR__ . '/calculation_stats_lib.php';

header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    api_json_response(['ok' => false, 'error' => 'Method not allowed'], 405);
}

admin_start_session();
if (!isset($_SESSION['admin_user_id'])) {
    api_json_response(['ok' => false, 'error' => 'Требуется вход администратора.'], 401);
}

try {
    $pdo = api_pdo();
    admin_require_user($pdo);
    session_write_close();

    try {
        $range = calculation_stats_range($_GET);
        $filters = calculation_stats_filters($_GET);
    } catch (InvalidArgumentException $e) {
        api_json_response(['ok' => false, 'error' => $e->getMessage()], 400);
    }

    api_json_response(['ok' => true, 'stats' => calculation_stats_report($pdo, $range, $filters)]);
} catch (Throwable) {
    api_json_response(['ok' => false, 'error' => 'Не удалось загрузить статистику расчётов.'], 500);
}
