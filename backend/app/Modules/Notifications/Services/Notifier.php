<?php

namespace App\Modules\Notifications\Services;

use Illuminate\Support\Facades\DB;

class Notifier
{
    private static function push(string $type, ?int $userId, array $data): void
    {
        DB::table('app_notifications')->insert([
            'type' => $type,
            'user_id' => $userId,
            'data' => json_encode($data, JSON_UNESCAPED_UNICODE),
            'created_at' => now(),
        ]);
    }

    private static function brokenOf(array $row): int
    {
        return (int) ($row['qty_repairable'] ?? 0) + (int) ($row['qty_broken'] ?? 0);
    }

    private static function brokenAlert(string $type, ?int $userId, array $data, int $before, int $after): void
    {
        if ($after > $before) {
            self::push($type, $userId, $data + [
                'broken' => $after,
                'increase' => $after - $before,
            ]);
        }
    }

    public static function fromAudit(string $action, ?int $userId, ?array $old, ?array $new): void
    {
        $old ??= [];
        $new ??= [];

        switch ($action) {
            case 'events_created':
            case 'events_updated':
                self::push(
                    $action === 'events_created' ? 'event_created' : 'event_updated',
                    $userId,
                    [
                        'title' => $new['title'] ?? '',
                        'due_date' => $new['due_date'] ?? null,
                    ]
                );
                break;

            case 'equipment_created':
            case 'equipment_updated':
                $data = [
                    'floor' => $new['floor'] ?? $old['floor'] ?? '',
                    'name' => $new['name'] ?? $old['name'] ?? '',
                    'total' => $new['qty_total'] ?? null,
                ];

                self::push(
                    $action === 'equipment_created' ? 'inventory_added' : 'inventory_updated',
                    $userId,
                    $data
                );

                self::brokenAlert(
                    'inventory_broken',
                    $userId,
                    $data,
                    self::brokenOf($old),
                    self::brokenOf($new)
                );
                break;

            case 'inspection_recorded':
                $data = [
                    'floor' => $old['floor'] ?? '',
                    'name' => $old['name'] ?? '',
                    'total' => $old['qty_total'] ?? null,
                ];

                self::push('inventory_inspected', $userId, $data);

                self::brokenAlert(
                    'inventory_broken',
                    $userId,
                    $data,
                    self::brokenOf($old),
                    (int) ($new['qty_repairable'] ?? 0) + (int) ($new['qty_unrepairable'] ?? 0)
                );
                break;

            case 'labs_created':
            case 'labs_updated':
                $data = [
                    'lab' => $new['lab'] ?? $old['lab'] ?? '',
                    'item' => $new['item'] ?? $old['item'] ?? '',
                    'total' => $new['qty_total'] ?? null,
                ];

                self::push(
                    $action === 'labs_created' ? 'lab_added' : 'lab_updated',
                    $userId,
                    $data
                );

                self::brokenAlert(
                    'lab_broken',
                    $userId,
                    $data,
                    (int) ($old['qty_broken'] ?? 0),
                    (int) ($new['qty_broken'] ?? 0)
                );
                break;

            // Repair notifications
            case 'repair_created':
            case 'repair_updated':
            case 'repair_completed':
            case 'repair_returned':
                $data = [
                    'ticket_id' => $new['id'] ?? $old['id'] ?? null,
                    'requester_type' => $new['requester_type'] ?? $old['requester_type'] ?? '',
                    'requester_name' => $new['requester_name'] ?? $old['requester_name'] ?? '',
                    'item_name' => $new['item_name'] ?? $old['item_name'] ?? '',
                    'issue' => $new['issue'] ?? $old['issue'] ?? '',
                    'room' => $new['room'] ?? $old['room'] ?? '',
                    'status' => $new['status'] ?? $old['status'] ?? 'pending',
                ];

                $types = [
                    'repair_created' => 'repair_created',
                    'repair_updated' => 'repair_updated',
                    'repair_completed' => 'repair_completed',
                    'repair_returned' => 'repair_returned',
                ];

                self::push($types[$action], $userId, $data);
                break;
                    case 'repair_created':
            case 'repair_updated':
            case 'repair_completed':
            case 'repair_returned':
                $data = [
                    'ticket_id' => $new['id'] ?? $old['id'] ?? null,
                    'requester_name' => $new['requester_name'] ?? $old['requester_name'] ?? '',
                    'item_name' => $new['item_name'] ?? $old['item_name'] ?? '',
                    'status' => $new['status'] ?? $old['status'] ?? 'pending',
                ];

                $types = [
                    'repair_created' => 'repair_created',
                    'repair_updated' => 'repair_updated',
                    'repair_completed' => 'repair_completed',
                    'repair_returned' => 'repair_returned',
                ];

                self::push($types[$action], $userId, $data);
                break;
                }
    }
}