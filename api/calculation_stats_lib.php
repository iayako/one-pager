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

function summarize_calculation_stats(iterable $rows): array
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

function calculation_stats(PDO $pdo): array
{
    $rows = $pdo->query(<<<'SQL'
        SELECT JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.auctionName')) AS auctions,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.vehicleAge')) AS ages,
            JSON_UNQUOTE(JSON_EXTRACT(inputs_json, '$.engineType')) AS engines,
            COUNT(*) AS calculation_count,
            DATE(MIN(created_at)) AS first_date,
            DATE(MAX(created_at)) AS last_date
        FROM calculation_log
        GROUP BY auctions, ages, engines
        SQL);

    return summarize_calculation_stats($rows);
}
