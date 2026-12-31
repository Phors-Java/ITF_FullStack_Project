<?php

namespace App\Modules\Assets\Services;

use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class CalendarReminderService
{
    private const TIMEZONE = 'Asia/Phnom_Penh';

    public function sendDueReminders(): array
    {
        $today = Carbon::today(self::TIMEZONE);

        $result = [
            'events_checked' => 0,
            'messages_sent' => 0,
            'messages_skipped' => 0,
            'messages_failed' => 0,
        ];

        $token = (string) config('services.telegram.bot_token');
        $groupChatId = (string) config('services.telegram.group_chat_id');
        $fallbackChatId = (string) config('services.telegram.personal_chat_id');

        if ($token === '' || $groupChatId === '') {
            Log::warning('Calendar Telegram reminders skipped: Telegram configuration missing.');

            return $result;
        }

        $events = DB::table('events')
            ->leftJoin(
                'staff_members',
                'events.assigned_staff_id',
                '=',
                'staff_members.id'
            )
            ->where('events.reminder_enabled', true)
            ->where('events.status', '!=', 'done')
            ->select(
                'events.*',
                'staff_members.telegram_chat_id as assigned_staff_telegram_chat_id'
            )
            ->get();

        foreach ($events as $event) {
            $result['events_checked']++;

            try {
                $dueDate = Carbon::parse(
                    $event->due_date,
                    self::TIMEZONE
                )->startOfDay();

                $daysUntilDue = (int) $today->diffInDays($dueDate, false);

                $reminderType = match ($daysUntilDue) {
                    3 => 'due_3_days',
                    1 => 'due_1_day',
                    0 => 'due_today',
                    default => $daysUntilDue < 0 ? 'overdue_daily' : null,
                };

                if ($reminderType === null) {
                    continue;
                }

                $privateChatId = trim(
                    (string) ($event->assigned_staff_telegram_chat_id ?: $fallbackChatId)
                );

                $recipients = [
                    [
                        'type' => 'group',
                        'chat_id' => $groupChatId,
                    ],
                ];

                if ($privateChatId !== '') {
                    $recipients[] = [
                        'type' => 'private',
                        'chat_id' => $privateChatId,
                    ];
                }

                $message = $this->buildMessage(
                    $event,
                    $reminderType,
                    $dueDate
                );

                foreach ($recipients as $recipient) {
                    $status = $this->sendOnce(
                        $token,
                        (int) $event->id,
                        $reminderType,
                        $today->toDateString(),
                        $recipient['type'],
                        $recipient['chat_id'],
                        $message
                    );

                    if ($status === 'sent') {
                        $result['messages_sent']++;
                    } elseif ($status === 'skipped') {
                        $result['messages_skipped']++;
                    } else {
                        $result['messages_failed']++;
                    }
                }
            } catch (Throwable $e) {
                $result['messages_failed']++;

                Log::error('Calendar reminder event failed.', [
                    'event_id' => $event->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return $result;
    }

    private function buildMessage(
        object $event,
        string $reminderType,
        Carbon $dueDate
    ): string {
        $title = trim((string) $event->title);
        $priority = ucfirst((string) ($event->priority ?? 'medium'));

        $heading = match ($reminderType) {
            'due_3_days' => '🔔 រំលឹកមុនថ្ងៃកំណត់ ៣ ថ្ងៃ',
            'due_1_day' => '⚠️ រំលឹកមុនថ្ងៃកំណត់ ១ ថ្ងៃ',
            'due_today' => '🚨 ថ្ងៃនេះជាថ្ងៃកំណត់',
            'overdue_daily' => '❗ ការងារហួសថ្ងៃកំណត់',
            default => '🔔 Calendar Reminder',
        };

        $lines = [
            $heading,
            '',
            '📌 ការងារ: ' . $title,
            '📅 ថ្ងៃកំណត់: ' . $dueDate->format('Y-m-d'),
            '📊 ស្ថានភាព: ' . (string) $event->status,
            '⚡ អាទិភាព: ' . $priority,
        ];

        if (!empty($event->note)) {
            $lines[] = '📝 ចំណាំ: ' . (string) $event->note;
        }

        if ($reminderType === 'overdue_daily') {
            $daysOverdue = abs(
                (int) Carbon::today(self::TIMEZONE)->diffInDays($dueDate, false)
            );

            $lines[] = '⏰ ហួសកំណត់: ' . $daysOverdue . ' ថ្ងៃ';
        }

        $lines[] = '';
        $lines[] = '🏢 MSM Calendar Notification';

        return implode("\n", $lines);
    }

    private function sendOnce(
        string $token,
        int $eventId,
        string $reminderType,
        string $scheduledFor,
        string $recipientType,
        string $chatId,
        string $message
    ): string {
        $now = now(self::TIMEZONE);

        $inserted = DB::table('calendar_reminder_logs')->insertOrIgnore([
            'event_id' => $eventId,
            'reminder_type' => $reminderType,
            'scheduled_for' => $scheduledFor,
            'recipient_type' => $recipientType,
            'recipient_chat_id' => $chatId,
            'status' => 'processing',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $log = DB::table('calendar_reminder_logs')
            ->where('event_id', $eventId)
            ->where('reminder_type', $reminderType)
            ->where('scheduled_for', $scheduledFor)
            ->where('recipient_type', $recipientType)
            ->where('recipient_chat_id', $chatId)
            ->first();

        if (!$log) {
            return 'failed';
        }

        if ($inserted === 0) {
            if ($log->status === 'sent' || $log->status === 'processing') {
                return 'skipped';
            }

            DB::table('calendar_reminder_logs')
                ->where('id', $log->id)
                ->update([
                    'status' => 'processing',
                    'error_message' => null,
                    'updated_at' => $now,
                ]);
        }

        try {
            $response = Http::timeout(20)
                ->post(
                    "https://api.telegram.org/bot{$token}/sendMessage",
                    [
                        'chat_id' => $chatId,
                        'text' => $message,
                    ]
                );

            $response->throw();

            if (!$response->json('ok')) {
                throw new \RuntimeException(
                    (string) $response->json('description', 'Telegram send failed')
                );
            }

            DB::table('calendar_reminder_logs')
                ->where('id', $log->id)
                ->update([
                    'status' => 'sent',
                    'error_message' => null,
                    'updated_at' => now(self::TIMEZONE),
                ]);

            return 'sent';
        } catch (Throwable $e) {
            DB::table('calendar_reminder_logs')
                ->where('id', $log->id)
                ->update([
                    'status' => 'failed',
                    'error_message' => mb_substr($e->getMessage(), 0, 60000),
                    'updated_at' => now(self::TIMEZONE),
                ]);

            Log::warning('Calendar Telegram message failed.', [
                'event_id' => $eventId,
                'recipient_type' => $recipientType,
                'chat_id' => $chatId,
                'error' => $e->getMessage(),
            ]);

            return 'failed';
        }
    }
}
