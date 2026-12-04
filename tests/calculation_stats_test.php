<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/calculation_stats_lib.php';

function expect_calculation_stats(mixed $actual, mixed $expected): void
{
    if ($actual !== $expected) {
        throw new RuntimeException('Unexpected statistics: ' . json_encode($actual, JSON_UNESCAPED_UNICODE));
    }
}

function calculation_stats_row(?string $auction, ?string $age, ?string $engine, int $count, string $date): array
{
    return [
        'auctions' => $auction,
        'ages' => $age,
        'engines' => $engine,
        'calculation_count' => $count,
        'first_date' => $date,
        'last_date' => $date,
    ];
}

$empty = ['total' => 0, 'firstDate' => null, 'lastDate' => null, 'auctions' => [], 'ages' => [], 'engines' => []];
expect_calculation_stats(array_intersect_key(summarize_calculation_stats([]), $empty), $empty);
expect_calculation_stats(summarize_calculation_stats([])['trackPrice'], ['median' => null, 'count' => 0]);

$rows = [
    calculation_stats_row(' USS Tokyo ', '3to5', 'gasoline', 3, '2026-12-01'),
    calculation_stats_row('USS TOKYO', 'under3', 'hybrid', 2, '2026-11-30'),
    calculation_stats_row('NPS Osaka', 'over5', 'gasoline', 1, '2026-09-10'),
    calculation_stats_row('NISSAN PLAZASOL OSAKA (NPS)', 'over5', 'hybrid', 2, '2026-10-10'),
    calculation_stats_row('Sogo Hakata', 'over5', 'hybrid', 1, '2026-08-03'),
    calculation_stats_row('arbitrary text from the public endpoint', 'unknown', null, 2, '2026-08-04'),
    calculation_stats_row('', null, 'null', 1, '2026-08-05'),
];
$stats = summarize_calculation_stats($rows);
expect_calculation_stats($stats['total'], 12);
expect_calculation_stats($stats['firstDate'], '2026-08-03');
expect_calculation_stats($stats['lastDate'], '2026-12-01');
expect_calculation_stats(array_column($stats['auctions'], 'count', 'label'), [
    'USS TOKYO' => 5,
    'NISSAN PLAZASOL OSAKA (NPS)' => 3,
    'SOGO HAKATA' => 1,
    'Вне справочника' => 2,
    'Не указано' => 1,
]);
expect_calculation_stats(array_column($stats['ages'], 'count', 'label')['Старше 5 лет'], 4);
expect_calculation_stats(array_column($stats['engines'], 'count', 'label')['Гибрид'], 5);
expect_calculation_stats(array_column($stats['engines'], 'count', 'label')['Не указано'], 3);

$rows = [];
foreach (array_slice(default_auction_options(), 0, 12) as $auction) {
    $rows[] = calculation_stats_row($auction['name'], '3to5', 'gasoline', 1, '2026-12-01');
}
$rows[] = calculation_stats_row(null, null, null, 15, '2026-12-01');
$stats = summarize_calculation_stats($rows);
expect_calculation_stats($stats['total'], 27);
expect_calculation_stats(count($stats['auctions']), 12);
expect_calculation_stats($stats['auctions'][10], ['label' => 'Остальные аукционы', 'count' => 2]);
expect_calculation_stats(array_sum(array_column($stats['auctions'], 'count')), $stats['total']);

$now = new DateTimeImmutable('2026-12-01 21:30:00+00:00');
$range = calculation_stats_range(['period' => '7'], $now);
expect_calculation_stats($range['from']->format('Y-m-d H:i:sP'), '2026-11-26 00:00:00+03:00');
expect_calculation_stats($range['to']->format('Y-m-d H:i:sP'), '2026-12-02 00:00:00+03:00');
expect_calculation_stats(calculation_stats_range([], $now)['from'], null);

foreach ([
    ['period' => ['30']],
    ['period' => 'invalid'],
    ['period' => 'custom', 'from' => '2026-02-29', 'to' => '2026-12-02'],
    ['period' => 'custom', 'from' => '2026-12-02', 'to' => '2026-12-01'],
    ['period' => 'custom', 'from' => '2026-12-02', 'to' => '2026-12-03'],
] as $invalid) {
    try {
        calculation_stats_range($invalid, $now);
    } catch (InvalidArgumentException) {
        continue;
    }
    throw new RuntimeException('Invalid statistics period was accepted.');
}

$rows = [
    calculation_stats_row('USS TOKYO', '3to5', 'gasoline', 3, '2026-12-02') + ['calculation_day' => '2026-12-02'],
    calculation_stats_row('USS TOKYO', 'under3', 'hybrid', 2, '2026-12-02') + ['calculation_day' => '2026-12-02'],
    calculation_stats_row('NPS Osaka', 'over5', 'gasoline', 1, '2026-11-30') + ['calculation_day' => '2026-11-30'],
];
$daily = [];
$stats = summarize_calculation_stats($rows, $daily);
expect_calculation_stats($daily, ['2026-12-02' => 5, '2026-11-30' => 1]);
$custom = calculation_stats_range(['period' => 'custom', 'from' => '2026-11-30', 'to' => '2026-12-02'], $now);
expect_calculation_stats(calculation_stats_trend($daily, $custom['from'], $custom['to']), [
    'unit' => 'day',
    'points' => [
        ['from' => '2026-11-30', 'to' => '2026-11-30', 'count' => 1],
        ['from' => '2026-12-01', 'to' => '2026-12-01', 'count' => 0],
        ['from' => '2026-12-02', 'to' => '2026-12-02', 'count' => 5],
    ],
]);
foreach (['week' => '-89 days', 'month' => '-240 days', 'year' => '-5 years'] as $unit => $start) {
    $from = $range['today']->modify($start);
    $trend = calculation_stats_trend($daily, $from, $range['today']);
    expect_calculation_stats($trend['unit'], $unit);
    expect_calculation_stats($trend['points'][0]['from'], $from->format('Y-m-d'));
    expect_calculation_stats($trend['points'][array_key_last($trend['points'])]['to'], '2026-12-02');
    expect_calculation_stats(array_sum(array_column($trend['points'], 'count')), $stats['total']);
}

$reportRows = [
    calculation_stats_row('USS Tokyo', '3to5', 'gasoline', 2, '2026-12-01')
        + ['auction_price' => '600000', 'track_price' => '1500000'],
    calculation_stats_row('USS Tokyo', '3to5', 'gasoline', 1, '2026-12-01')
        + ['auction_price' => '1800000', 'track_price' => '3000000'],
    calculation_stats_row('NPS Osaka', 'over5', 'hybrid', 1, '2026-12-01')
        + ['auction_price' => '1200000', 'track_price' => '1000000'],
    calculation_stats_row('NPS Osaka', 'over5', 'hybrid', 2, '2026-12-01')
        + ['auction_price' => 'invalid', 'track_price' => '0'],
];
$report = summarize_calculation_stats($reportRows);
expect_calculation_stats($report['auctionPrice'], ['median' => 900000, 'count' => 4]);
expect_calculation_stats($report['trackPrice'], ['median' => 1500000, 'count' => 4]);
expect_calculation_stats(array_column($report['budgets'], 'count'), [0, 1, 2, 0, 1]);
expect_calculation_stats($report['segments'], [
    ['age' => '3to5', 'engine' => 'gasoline', 'count' => 3, 'track' => ['median' => 1500000, 'count' => 3]],
    ['age' => 'over5', 'engine' => 'hybrid', 'count' => 3, 'track' => ['median' => 1000000, 'count' => 1]],
]);

$previous = calculation_stats_previous_range($range);
expect_calculation_stats($previous['from']->format('Y-m-d'), '2026-11-19');
expect_calculation_stats($previous['to']->format('Y-m-d'), '2026-11-25');
expect_calculation_stats($previous['until']->format('Y-m-d H:i:sP'), '2026-11-25 00:30:00+03:00');
$older = calculation_stats_range(['period' => 'custom', 'from' => '2026-11-15', 'to' => '2026-11-20'], $now);
expect_calculation_stats($older['until']->format('Y-m-d H:i:sP'), '2026-11-21 00:00:00+03:00');
expect_calculation_stats(calculation_stats_previous_range($older)['until']->format('Y-m-d H:i:sP'), '2026-11-15 00:00:00+03:00');
$trend = calculation_stats_trend($daily, $range['from'], $range['to'], ['2026-11-25' => 4]);
expect_calculation_stats($trend['points'][6]['previousCount'], 4);
expect_calculation_stats(array_sum(array_column($trend['points'], 'previousCount')), 4);

expect_calculation_stats(calculation_stats_filters(['age' => '3to5', 'engine' => 'hybrid']), ['age' => '3to5', 'engine' => 'hybrid']);
try {
    calculation_stats_filters(['age' => ['3to5']]);
    throw new RuntimeException('Invalid segment was accepted.');
} catch (InvalidArgumentException) {
    // Expected.
}

echo "Calculation statistics tests passed\n";
