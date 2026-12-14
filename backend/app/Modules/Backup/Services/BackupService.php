<?php

namespace App\Modules\Backup\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class BackupService
{
    public static function run(?int $userId = null): string
    {
        $db = config('database.connections.mysql');
        $xampp = 'C:\xampp\mysql\bin\mysqldump.exe';
        File::ensureDirectoryExists(storage_path('app/backups'));
        $name = 'backup_' . now('Asia/Phnom_Penh')->format('Ymd_His') . '.sql';
        $path = storage_path("app/backups/$name");

        $result = Process::env([
            'MYSQL_PWD' => (string) $db['password'],
            'SystemRoot' => getenv('SystemRoot') ?: 'C:\Windows',
        ])->timeout(300)->run([
            file_exists($xampp) ? $xampp : 'mysqldump',
            '--host=' . $db['host'], '--port=' . $db['port'], '--user=' . $db['username'],
            '--single-transaction', '--result-file=' . $path, $db['database'],
        ]);

        if ($result->failed()) {
            File::delete($path);
            throw new \RuntimeException('Backup failed: ' . $result->errorOutput());
        }
        AuditLog::record('backup_created', $userId, null, null, ['file' => $name]);

        return $name;
    }
}