<?php
declare(strict_types=1);

require_once __DIR__ . '/calculation_config_lib.php';

function calculation_stats_auction_labels(): array
{
    $labels = [];
    foreach (default_auction_options() as $auction) {
        $labels[strtoupper($auction['name'])] = $auction['name'];
    }

    // Названия из списка аукционов до перехода на прайс SBT.
    // Для однозначных совпадений объединяем старые и новые записи.
    return $labels + [
        'HONDA AA TOKYO' => 'HONDA AA TOKYO',
        'LUM NAGOYA N.' => 'LUM NAGOYA',
        'NPS FUKUOKA N.' => 'NISSAN PLAZASOL FUKUOKA (NPS)',
        'NPS GIFU' => 'NISSAN PLAZASOL GIFU (NPS)',
        'NPS OSAKA' => 'NISSAN PLAZASOL OSAKA (NPS)',
        'ORIX FUKUOKA N.' => 'ORIX FUKUOKA',
        'USS R-NAGOYA' => 'USS R NAGOYA',
        'BAYAUC' => 'BAY AUC',
        'ISUZU TOKYO' => 'ISUZU TOKYO',
        'JAA' => 'JAA TOKYO',
        'LUM TOKYO N.' => 'LUM TOKYO N.',
        'ORIX ATSUGI N.' => 'ORIX ATSUGI',
        'LUM KOBE N.' => 'LUM KOBE',
        'ZERO OSAKA' => 'ZERO CAR SELECTION OSAKA',
        'ZERO SHONAN' => 'ZERO CAR SELECTION SHONAN',
        'ARAI AA BAYSIDE' => 'ARAI AA BAYSIDE',
        'ZERO CHIBA' => 'ZERO CAR SELECTION CHIBA',
        'ZERO HAKATA' => 'ZERO CAR SELECTION HAKATA',
        'HONDA AA SENDAI' => 'HONDA SENDAI',
        'NISSAN OSAKA' => 'NISSAN OSAKA',
        'ARAI AA SENDAI' => 'ARAI BAYSIDE SENDAI',
        'LUM FUKUOKA' => 'LUM FUKUOKA',
        'NPS SENDAI N.' => 'NISSAN PLAZASOL SENDAI (NPS)',
        'NPS TOCHIGI' => 'NPS TOCHIGI',
        'TAA KYUSYU' => 'TAA KYUSHU',
        'HERO MEMBERS AA' => 'HERO',
        'KCAA M. KYUSHU' => 'KCAA MINAMIKYUSHU',
        'ARAI AA OYAMA' => 'ARAI AA OYAMA',
        'ZERO CHUBU' => 'ZERO CAR SELECTION CHUBU',
        'USS HOKURIKO' => 'USS HOKURIKU',
        'ZERO SENDAI' => 'ZERO CAR SELECTION SENDAI',
        'ARAI OYAMA VT' => 'ARAI OYAMA VANTORA',
        'NAA NAGOYA N.' => 'NAA NAGOYA',
        'TAA HYOGO' => 'TAA HYOUGO (LAA KANSAI)',
        'AUCNET' => 'AUCNET',
        'AEP NYUSATSU' => 'AEP NYUSATSU',
        'NPS TOMAKOMAI' => 'NISSAN PLAZASOL TOKYO TOMAKOMAI (NPS)',
        'SAKURA NYUSATSU' => 'SAKURA NYUSATSU',
        'SOGO INTERNET' => 'SOGO INTERNET',
        'TAA SOUTH KYUSYU' => 'TAA MINAMIKYUSHU',
        'SOGO NARITA 1' => 'SOGO NARITA 1',
        'SOGO NARITA 2' => 'SOGO NARITA 2',
        'SOGO HAKATA' => 'SOGO HAKATA',
        'SOGO NARITA 3' => 'SOGO NARITA 3',
        'SOGO TOMAKOMAI' => 'SOGO TOMAKOMAI',
        'ZERO HOKKAIDO' => 'ZERO CAR SELECTION HOKKAIDO',
        'YANASE AND AUCNET' => 'YANASE&AUCNET',
    ];
}

function summarize_calculation_stats(iterable $rows, array &$dailyCounts = []): array
{
    $labels = [
        'auctions' => calculation_stats_auction_labels(),
        'ages' => ['UNDER3' => 'Младше 3 лет', '3TO5' => 'От 3 до 5 лет', 'OVER5' => 'Старше 5 лет'],
        'engines' => ['GASOLINE' => 'ДВС бензиновый', 'HYBRID' => 'Гибрид'],
    ];
    $counts = ['auctions' => [], 'ages' => [], 'engines' => []];
    $total = 0;
    $firstDate = null;
    $lastDate = null;

    foreach ($rows as $row) {
        $count = (int) $row['calculation_count'];
        $total += $count;
        $firstDate = min($firstDate ?? $row['first_date'], $row['first_date']);
        $lastDate = max($lastDate ?? $row['last_date'], $row['last_date']);
        if (isset($row['calculation_day'])) {
            $day = $row['calculation_day'];
            $dailyCounts[$day] = ($dailyCounts[$day] ?? 0) + $count;
        }
        foreach ($labels as $field => $names) {
            $code = strtoupper(trim((string) ($row[$field] ?? '')));
            $label = $names[$code] ?? (in_array($code, ['', 'NULL'], true) ? 'Не указано' : 'Вне справочника');
            $counts[$field][$label] = ($counts[$field][$label] ?? 0) + $count;
        }
    }

    foreach ($counts as $field => $category) {
        ksort($category, SORT_STRING);
        arsort($category, SORT_NUMERIC);
        if ($field === 'auctions') {
            // Служебные категории учитываются в общем числе, но не занимают места в рейтинге.
            $other = array_intersect_key($category, array_flip(['Не указано', 'Вне справочника']));
            $ranked = array_diff_key($category, $other);
            $tail = array_sum(array_slice($ranked, 10));
            $category = array_slice($ranked, 0, 10);
            if ($tail > 0) {
                $category['Остальные аукционы'] = $tail;
            }
            $category += $other;
        }
        $items = [];
        foreach ($category as $label => $count) {
            $items[] = ['label' => $label, 'count' => $count];
        }
        $counts[$field] = $items;
    }

    return ['total' => $total, 'firstDate' => $firstDate, 'lastDate' => $lastDate] + $counts;
}

function calculation_stats_range(array $params, ?DateTimeImmutable $now = null): array
{
    $tz = new DateTimeZone('Europe/Moscow');
    $today = ($now ?? new DateTimeImmutable('now', $tz))->setTimezone($tz)->setTime(0, 0);
    $period = $params['period'] ?? 'all';
    if ($period === 'all') {
        return ['from' => null, 'to' => null, 'today' => $today];
    }
    if (in_array($period, ['7', '30', '90'], true)) {
        return ['from' => $today->modify('-' . ((int) $period - 1) . ' days'), 'to' => $today, 'today' => $today];
    }
    if ($period !== 'custom') {
        throw new InvalidArgumentException('Выберите допустимый период.');
    }

    $parseDate = static function (mixed $value) use ($tz): ?DateTimeImmutable {
        if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value)) {
            return null;
        }
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, $tz);
        return $date && $date->format('Y-m-d') === $value ? $date : null;
    };
    $from = $parseDate($params['from'] ?? null);
    $to = $parseDate($params['to'] ?? null);
    if (!$from || !$to || $from->format('Y-m-d') < '2000-01-01' || $from > $to || $to > $today) {
        throw new InvalidArgumentException('Укажите корректные даты. Начало должно быть не раньше 01.01.2000, окончание не позже сегодня.');
    }
    return ['from' => $from, 'to' => $to, 'today' => $today];
}

function calculation_stats_trend(array $dailyCounts, ?DateTimeImmutable $from, DateTimeImmutable $to): array
{
    if (!$from || $from > $to) {
        return ['unit' => 'day', 'points' => []];
    }
    $days = $from->diff($to)->days + 1;
    $unit = match (true) {
        $days <= 42 => 'day',
        $days <= 182 => 'week',
        $days <= 1461 => 'month',
        default => 'year',
    };
    $points = [];
    for ($start = $from; $start <= $to; $start = $end->modify('+1 day')) {
        $end = min($to, match ($unit) {
            'day' => $start,
            'week' => $start->modify('sunday this week'),
            'month' => $start->modify('last day of this month'),
            'year' => $start->setDate((int) $start->format('Y'), 12, 31),
        });
        $count = 0;
        for ($day = $start; $day <= $end; $day = $day->modify('+1 day')) {
            $count += $dailyCounts[$day->format('Y-m-d')] ?? 0;
        }
        $points[] = ['from' => $start->format('Y-m-d'), 'to' => $end->format('Y-m-d'), 'count' => $count];
    }
    return ['unit' => $unit, 'points' => $points];
}

function calculation_stats(PDO $pdo, ?array $range = null): array
{
    $range ??= calculation_stats_range([]);
    // created_at хранится как TIMESTAMP. Границы сравниваем в UTC, а даты в отчёте — по Москве.
    $pdo->exec("SET SESSION time_zone = '+00:00'");
    $sql = <<<'SQL'
        SELECT DATE(CONVERT_TZ(created_at, '+00:00', '+03:00')) AS calculation_day,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.auctionName')) AS auctions,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.vehicleAge')) AS ages,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.engineType')) AS engines,
            COUNT(*) AS calculation_count,
            DATE(CONVERT_TZ(MIN(created_at), '+00:00', '+03:00')) AS first_date,
            DATE(CONVERT_TZ(MAX(created_at), '+00:00', '+03:00')) AS last_date
        FROM calculation_log
        SQL;
    $params = [];
    if ($range['from'] !== null) {
        $utc = new DateTimeZone('UTC');
        $sql .= ' WHERE created_at >= ? AND created_at < ?';
        $params = [
            $range['from']->setTimezone($utc)->format('Y-m-d H:i:s'),
            $range['to']->modify('+1 day')->setTimezone($utc)->format('Y-m-d H:i:s'),
        ];
    }
    $stmt = $pdo->prepare($sql . ' GROUP BY calculation_day, auctions, ages, engines');
    $stmt->execute($params);

    $dailyCounts = [];
    $stats = summarize_calculation_stats($stmt, $dailyCounts);
    $from = $range['from'];
    if ($from === null && $stats['firstDate'] !== null) {
        $from = new DateTimeImmutable($stats['firstDate'], $range['today']->getTimezone());
    }
    $to = $range['to'] ?? $range['today'];
    return $stats + [
        'range' => ['from' => $from?->format('Y-m-d'), 'to' => $from ? $to->format('Y-m-d') : null],
        'trend' => calculation_stats_trend($dailyCounts, $from, $to),
    ];
}
