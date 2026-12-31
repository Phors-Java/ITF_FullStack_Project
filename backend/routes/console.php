
<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use App\Modules\Assets\Services\CalendarReminderService;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
|--------------------------------------------------------------------------
| Backup Command
|--------------------------------------------------------------------------
*/

Artisan::command('backup:run', function () {
    $this->info(
        \App\Modules\Backup\Services\BackupService::run()
    );
})->purpose('Run MSM backup');

/*
|--------------------------------------------------------------------------
| Scheduled Backup
|--------------------------------------------------------------------------
*/

Schedule::command('backup:run')
    ->dailyAt('12:00')
    ->timezone('Asia/Phnom_Penh');

/*
|--------------------------------------------------------------------------
| Calendar Telegram Reminders
|--------------------------------------------------------------------------
*/

Artisan::command('calendar:send-reminders', function () {
    $this->info('Starting Calendar Telegram reminders...');

    $result = app(CalendarReminderService::class)
        ->sendDueReminders();

    $this->table(
        ['Result', 'Count'],
        [
            ['Events checked', $result['events_checked']],
            ['Messages sent', $result['messages_sent']],
            ['Messages skipped', $result['messages_skipped']],
            ['Messages failed', $result['messages_failed']],
        ]
    );

    $this->info('Calendar reminders completed.');
})->purpose('Send Calendar Telegram reminders');

Schedule::command('calendar:send-reminders')
    ->dailyAt('08:00')
    ->timezone('Asia/Phnom_Penh')
    ->withoutOverlapping();
