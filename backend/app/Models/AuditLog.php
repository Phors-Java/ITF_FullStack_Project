<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['old_values' => 'array', 'new_values' => 'array'];

    public static function record(string $action, ?int $userId, ?Model $target = null, ?array $old = null, ?array $new = null): void
    {
        static::create([
            'user_id' => $userId,
            'action' => $action,
            'target_type' => $target ? class_basename($target) : null,
            'target_id' => $target?->getKey(),
            'old_values' => $old,
            'new_values' => $new,
            'ip' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);

        try {
            \App\Modules\Notifications\Services\Notifier::fromAudit($action, $userId, $old, $new);
        } catch (\Throwable $e) {
            report($e);
        }
    }
}