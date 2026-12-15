<?php

namespace App\Modules\Backup\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class BackupService
{
    private static function client(string $tool)
    {
        $db = config('database.connections.mysql');
        $xampp = "C:\\xampp\\mysql\\bin\\$tool.exe";
        $process = Process::env([
            'MYSQL_PWD' => (string) $db['password'],
            'SystemRoot' => getenv('SystemRoot') ?: 'C:\Windows',
        ])->timeout(300);
        $args = [file_exists($xampp) ? $xampp : $tool, '--host=' . $db['host'], '--port=' . $db['port'], '--user=' . $db['username']];

        return [$process, $args, $db['database']];
    }

    public static function run(?int $userId = null): string
    {
        File::ensureDirectoryExists(storage_path('app/backups'));
        $name = 'backup_' . now('Asia/Phnom_Penh')->format('Ymd_His') . '.sql';
        $path = storage_path("app/backups/$name");
        [$process, $args, $database] = self::client('mysqldump');

        $result = $process->run([...$args, '--single-transaction', '--result-file=' . $path, $database]);
        if ($result->failed()) {
            File::delete($path);
            throw new \RuntimeException('Backup failed: ' . $result->errorOutput());
        }
        AuditLog::record('backup_created', $userId, null, null, ['file' => $name]);

        return $name;
    }

    private static function import(string $path): void
    {
        Artisan::call('db:wipe', ['--force' => true]);
        [$process, $args, $database] = self::client('mysql');
        $result = $process->input(File::get($path))->run([...$args, $database]);
        if ($result->failed()) {
            throw new \RuntimeException($result->errorOutput());
        }
    }

    public static function restore(string $name, int $userId): string
    {
        set_time_limit(600);
        $safety = self::run($userId);
        try {
            self::import(storage_path("app/backups/$name"));
        } catch (\Throwable $e) {
            self::import(storage_path("app/backups/$safety"));
            throw new \RuntimeException('Restore failed, previous data kept: ' . $e->getMessage());
        }
        Artisan::call('migrate', ['--force' => true]);
        AuditLog::record('backup_restored', $userId, null, null, ['file' => $name, 'safety_copy' => $safety]);

        return $safety;
    }
}