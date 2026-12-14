<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

\Illuminate\Support\Facades\Artisan::command('backup:run', function () {
    $this->info(\App\Modules\Backup\Services\BackupService::run());
});
\Illuminate\Support\Facades\Schedule::command('backup:run')->dailyAt('12:00')->timezone('Asia/Phnom_Penh');