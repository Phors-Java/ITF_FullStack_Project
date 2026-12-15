<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class HardwareSeeder extends Seeder
{
    public function run(): void
    {
        // name => quantity, or [quantity, unrepairable]
        $floors = [
            'ជាន់ផ្ទាល់ដី' => ['TP-Link' => 2, 'UniFi AC Pro' => 1, 'Switch Hub 24 port' => 2, 'Camera' => [9, 2]],
            'ជាន់ទី១' => ['TP-Link' => 1, 'UniFi AC Pro' => 1, 'Switch Hub 24 port' => 2, 'Switch Hub 16 port' => 1, 'DVR 32 port' => 1, 'Camera' => 8],
            'ជាន់ទី២' => ['UniFi AC Pro' => 1, 'Camera' => [7, 4], 'Switch Hub 24 port' => 4, 'MikroTik Cloud Router Switch' => 1, 'ONU' => 1, 'Rack Mount 24U' => 1, 'Dell Server R710' => 1, 'LCD Monitor 32 inch' => 1, 'LCD Monitor Dell 19 inch' => 43, 'Ncomputing' => 40, 'Mouse' => 43, 'Keyboard' => 43, 'System Unit' => 2],
            'ជាន់ទី៣' => ['Camera' => [10, 4], 'UniFi AC Pro' => 1, 'TP-Link' => 2, 'Switch Hub 24 port' => 2, 'Switch Hub 16 port' => 1],
            'ជាន់ទី៤' => ['UniFi AC Pro' => 1, 'Switch Hub 24 port' => 1],
        ];

        foreach ($floors as $floor => $items) {
            foreach ($items as $name => $value) {
                [$total, $broken] = is_array($value) ? $value : [$value, 0];
                $key = ['floor' => $floor, 'name' => $name];
                if (DB::table('equipment')->where($key)->exists()) {
                    continue;
                }
                DB::table('equipment')->insert($key + [
                    'qty_total' => $total,
                    'qty_broken' => $broken,
                    'note' => $broken ? "មិនអាចជួសជុលបាន: $broken (បញ្ជី 18/08/2025)" : 'បញ្ជី 18/08/2025',
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }
    }
}