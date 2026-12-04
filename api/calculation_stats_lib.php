<?php
declare(strict_types=1);

require_once __DIR__ . '/calculation_config_lib.php';

const CALC_STATS_AGES = ['under3' => 'Младше 3 лет', '3to5' => 'От 3 до 5 лет', 'over5' => 'Старше 5 лет'];
const CALC_STATS_ENGINES = ['gasoline' => 'Бензиновый', 'hybrid' => 'Гибрид'];
const CALC_STATS_BUDGETS = [
    'До 1 млн ₽', '1–1,5 млн ₽', '1,5–2 млн ₽', '2–3 млн ₽', 'От 3 млн ₽',
];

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
        'ages' => array_change_key_case(CALC_STATS_AGES, CASE_UPPER),
        'engines' => array_change_key_case(CALC_STATS_ENGINES, CASE_UPPER),
    ];
    $counts = ['auctions' => [], 'ages' => [], 'engines' => []];
    $total = 0;
    $firstDate = null;
    $lastDate = null;
    $auctionPrices = [];
    $trackPrices = [];
    $budgets = array_fill(0, count(CALC_STATS_BUDGETS), 0);
    $segments = [];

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
        $price = calculation_stats_price($row['auction_price'] ?? null);
        $track = calculation_stats_price($row['track_price'] ?? null);
        if ($price !== null) {
            $auctionPrices[$price] = ($auctionPrices[$price] ?? 0) + $count;
        }
        if ($track !== null) {
            $trackPrices[$track] = ($trackPrices[$track] ?? 0) + $count;
            $budget = match (true) {
                $track < 1000000 => 0,
                $track < 1500000 => 1,
                $track < 2000000 => 2,
                $track < 3000000 => 3,
                default => 4,
            };
            $budgets[$budget] += $count;
        }

        $age = strtolower(trim((string) ($row['ages'] ?? '')));
        $engine = strtolower(trim((string) ($row['engines'] ?? '')));
        if (isset(CALC_STATS_AGES[$age], CALC_STATS_ENGINES[$engine])) {
            $key = $age . '/' . $engine;
            $segments[$key] ??= ['age' => $age, 'engine' => $engine, 'count' => 0, 'prices' => []];
            $segments[$key]['count'] += $count;
            if ($track !== null) {
                $segments[$key]['prices'][$track] = ($segments[$key]['prices'][$track] ?? 0) + $count;
            }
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

    uasort($segments, static fn(array $a, array $b): int => ($b['count'] <=> $a['count'])
        ?: ([$a['age'], $a['engine']] <=> [$b['age'], $b['engine']]));
    $segmentRows = [];
    foreach ($segments as $segment) {
        $segment['track'] = calculation_stats_median($segment['prices']);
        unset($segment['prices']);
        $segmentRows[] = $segment;
    }

    return ['total' => $total, 'firstDate' => $firstDate, 'lastDate' => $lastDate] + $counts + [
        'auctionPrice' => calculation_stats_median($auctionPrices),
        'trackPrice' => calculation_stats_median($trackPrices),
        'budgets' => array_map(static fn(string $label, int $count): array => ['label' => $label, 'count' => $count], CALC_STATS_BUDGETS, $budgets),
        'segments' => $segmentRows,
    ];
}

function calculation_stats_price(mixed $value): ?int
{
    if (!is_numeric($value)) {
        return null;
    }
    $amount = (float) $value;
    return $amount >= 1 && $amount <= 1e12 ? (int) round($amount) : null;
}

function calculation_stats_median(array $prices): array
{
    $count = array_sum($prices);
    if ($count === 0) {
        return ['median' => null, 'count' => 0];
    }
    ksort($prices, SORT_NUMERIC);
    $left = intdiv($count + 1, 2);
    $right = intdiv($count + 2, 2);
    $seen = 0;
    $lowerPrice = null;
    foreach ($prices as $price => $frequency) {
        $seen += $frequency;
        if ($seen >= $left) {
            $lowerPrice ??= $price;
        }
        if ($seen >= $right) {
            return ['median' => (int) round(($lowerPrice + $price) / 2), 'count' => $count];
        }
    }
    throw new LogicException('Invalid price frequencies.');
}

function calculation_stats_range(array $params, ?DateTimeImmutable $now = null): array
{
    $tz = new DateTimeZone('Europe/Moscow');
    $now = ($now ?? new DateTimeImmutable('now', $tz))->setTimezone($tz);
    $today = $now->setTime(0, 0);
    $period = $params['period'] ?? 'all';
    $base = ['today' => $today, 'until' => $now];
    if ($period === 'all') {
        return ['from' => null, 'to' => null] + $base;
    }
    if (in_array($period, ['7', '30', '90'], true)) {
        return ['from' => $today->modify('-' . ((int) $period - 1) . ' days'), 'to' => $today] + $base;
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
    return ['from' => $from, 'to' => $to] + array_replace($base, ['until' => min($now, $to->modify('+1 day'))]);
}

function calculation_stats_filters(array $params): array
{
    $filters = [];
    foreach (['age' => CALC_STATS_AGES, 'engine' => CALC_STATS_ENGINES] as $key => $choices) {
        $value = $params[$key] ?? '';
        if (!is_string($value) || ($value !== '' && !isset($choices[$value]))) {
            throw new InvalidArgumentException('Выберите допустимый возраст и тип двигателя.');
        }
        $filters[$key] = $value;
    }
    return $filters;
}

function calculation_stats_previous_range(array $range): ?array
{
    if ($range['from'] === null) {
        return null;
    }
    $days = $range['from']->diff($range['to'])->days + 1;
    return [
        'from' => $range['from']->modify("-$days days"),
        'to' => $range['from']->modify('-1 day'),
        'until' => $range['until']->modify("-$days days"),
        'today' => $range['today'],
    ];
}

function calculation_stats_trend(array $dailyCounts, ?DateTimeImmutable $from, DateTimeImmutable $to, ?array $previousDaily = null): array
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
        $previousCount = 0;
        for ($day = $start; $day <= $end; $day = $day->modify('+1 day')) {
            $count += $dailyCounts[$day->format('Y-m-d')] ?? 0;
            if ($previousDaily !== null) {
                $previousCount += $previousDaily[$day->modify("-$days days")->format('Y-m-d')] ?? 0;
            }
        }
        $point = ['from' => $start->format('Y-m-d'), 'to' => $end->format('Y-m-d'), 'count' => $count];
        $points[] = $previousDaily === null ? $point : $point + ['previousCount' => $previousCount];
    }
    return ['unit' => $unit, 'points' => $points];
}

function calculation_stats_conditions(array $range, array $filters, array $columns): array
{
    $utc = new DateTimeZone('UTC');
    $clauses = ['created_at < ?'];
    $params = [$range['until']->setTimezone($utc)->format('Y-m-d H:i:s')];
    if ($range['from'] !== null) {
        $clauses[] = 'created_at >= ?';
        $params[] = $range['from']->setTimezone($utc)->format('Y-m-d H:i:s');
    }
    foreach ($columns as $filter => $expression) {
        if ($filters[$filter] !== '') {
            $clauses[] = "LOWER(TRIM($expression)) = ?";
            $params[] = $filters[$filter];
        }
    }
    return [' WHERE ' . implode(' AND ', $clauses), $params];
}

function calculation_stats_rows(PDO $pdo, array $range, array $filters): PDOStatement
{
    $sql = <<<'SQL'
        SELECT DATE(CONVERT_TZ(created_at, '+00:00', '+03:00')) AS calculation_day,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.auctionName')) AS auctions,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.vehicleAge')) AS ages,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.engineType')) AS engines,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.auctionYen')) AS auction_price,
            JSON_UNQUOTE(JSON_EXTRACT(outputs_json, '$.grandTotalTrackRub')) AS track_price,
            COUNT(*) AS calculation_count,
            DATE(CONVERT_TZ(MIN(created_at), '+00:00', '+03:00')) AS first_date,
            DATE(CONVERT_TZ(MAX(created_at), '+00:00', '+03:00')) AS last_date
        FROM calculation_log
        SQL;
    [$where, $params] = calculation_stats_conditions($range, $filters, [
        'age' => "JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.vehicleAge'))",
        'engine' => "JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.engineType'))",
    ]);
    $stmt = $pdo->prepare($sql . $where . ' GROUP BY calculation_day, auctions, ages, engines, auction_price, track_price');
    $stmt->execute($params);
    return $stmt;
}

function calculation_stats_leads(PDO $pdo, array $range, array $filters): ?int
{
    [$where, $params] = calculation_stats_conditions($range, $filters, ['age' => 'vehicle_age', 'engine' => 'engine_type']);
    try {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM lead_request' . $where);
        $stmt->execute($params);
        return (int) $stmt->fetchColumn();
    } catch (PDOException $error) {
        if (in_array($error->getCode(), ['42S02', '42S22'], true)) {
            return null;
        }
        throw $error;
    }
}

function calculation_stats(PDO $pdo, ?array $range = null): array
{
    return calculation_stats_report($pdo, $range ?? calculation_stats_range([]), calculation_stats_filters([]));
}

function calculation_stats_report(PDO $pdo, array $range, array $filters): array
{
    // created_at хранится как TIMESTAMP. Границы сравниваем в UTC, а даты в отчёте — по Москве.
    $pdo->exec("SET SESSION time_zone = '+00:00'");
    $dailyCounts = [];
    $stats = summarize_calculation_stats(calculation_stats_rows($pdo, $range, $filters), $dailyCounts);
    $stats['leads'] = calculation_stats_leads($pdo, $range, $filters);
    $previous = null;
    $previousDaily = null;
    $previousRange = calculation_stats_previous_range($range);
    if ($previousRange !== null) {
        $previousDaily = [];
        $summary = summarize_calculation_stats(calculation_stats_rows($pdo, $previousRange, $filters), $previousDaily);
        $previous = array_intersect_key($summary, array_flip(['total', 'auctionPrice', 'trackPrice'])) + [
            'leads' => calculation_stats_leads($pdo, $previousRange, $filters),
            'from' => $previousRange['from']->format('Y-m-d'),
            'to' => $previousRange['to']->format('Y-m-d'),
        ];
    }
    $from = $range['from'];
    if ($from === null && $stats['firstDate'] !== null) {
        $from = new DateTimeImmutable($stats['firstDate'], $range['today']->getTimezone());
    }
    $to = $range['to'] ?? $range['today'];
    return $stats + [
        'range' => ['from' => $from?->format('Y-m-d'), 'to' => $from ? $to->format('Y-m-d') : null],
        'trend' => calculation_stats_trend($dailyCounts, $from, $to, $previousDaily),
        'previous' => $previous,
        'partialDay' => $to == $range['today'],
    ];
}
