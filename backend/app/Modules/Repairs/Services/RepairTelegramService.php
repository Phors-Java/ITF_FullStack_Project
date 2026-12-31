<?php

namespace App\Modules\Repairs\Services;

use App\Modules\Repairs\Models\RepairTicket;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

class RepairTelegramService
{
    /**
     * Send notification for a new repair request.
     */
    public function notifyNewRequest(
        RepairTicket $ticket,
        string $source
    ): void {
        $token = (string) config('services.telegram.bot_token');
      $chatId = (string) (
    config('services.telegram.group_chat_id')
    ?: config('services.telegram.chat_id')
);

        if ($token === '' || $chatId === '') {
            Log::warning(
                'Telegram notification skipped: configuration missing.',
                ['ticket_id' => $ticket->id]
            );

            return;
        }

        $message = $this->formatMessage($ticket, $source);

        // Send photo when a Cloudinary image is available.
        $photoUrl = $ticket->image_path;

        if (
            $photoUrl &&
            Str::startsWith($photoUrl, ['https://', 'http://'])
        ) {
            $sent = $this->sendPhoto(
                $token,
                $chatId,
                $photoUrl,
                Str::limit($message, 1000, '...')
            );

            if ($sent) {
                return;
            }

            // If photo delivery fails, still send text.
            Log::warning(
                'Telegram photo notification failed; trying text.',
                ['ticket_id' => $ticket->id]
            );
        }

        $this->sendMessage($token, $chatId, $message, $ticket->id);
    }

    /**
     * Format repair information.
     */
    private function formatMessage(
        RepairTicket $ticket,
        string $source
    ): string {
        $types = [
            'student' => 'Student (និស្សិត)',
            'lecturer' => 'Lecturer (សាស្ត្រាចារ្យ)',
            'staff' => 'Staff (បុគ្គលិក)',
        ];

        $type = $types[$ticket->requester_type]
            ?? $ticket->requester_type;

        $lines = [
            '🔔 NEW REPAIR REQUEST',
            'Source: ' . $source,
            'Ticket: #' . $ticket->id,
            'Requester: ' . $ticket->requester_name,
            'Type: ' . $type,
        ];

        if ($ticket->faculty) {
            $lines[] = 'Faculty: ' . $ticket->faculty;
        }

        if ($ticket->department) {
            $lines[] = 'Office: ' . $ticket->department;
        }

        if ($ticket->room) {
            $lines[] = 'Room: ' . $ticket->room;
        }

        if ($ticket->academic_year) {
            $lines[] = 'Academic Year: ' . $ticket->academic_year;
        }

        $lines[] = 'Item: ' . $ticket->item_name;
        $lines[] = 'Issue: ' . Str::limit(
            (string) $ticket->issue,
            500,
            '...'
        );
        $lines[] = 'Status: ' . $ticket->status;
        $lines[] = 'Date: ' . $ticket->received_at;

        return implode("\n", $lines);
    }

    /**
     * Send Telegram text message.
     */
    private function sendMessage(
        string $token,
        string $chatId,
        string $message,
        int $ticketId
    ): bool {
        try {
            $response = Http::timeout(15)->post(
                "https://api.telegram.org/bot{$token}/sendMessage",
                [
                    'chat_id' => $chatId,
                    'text' => $message,
                ]
            );

            if (
                $response->successful() &&
                $response->json('ok') === true
            ) {
                return true;
            }

            Log::warning(
                'Telegram text notification was rejected.',
                [
                    'ticket_id' => $ticketId,
                    'http_status' => $response->status(),
                ]
            );

        } catch (Throwable $e) {
            Log::warning(
                'Telegram text notification request failed.',
                ['ticket_id' => $ticketId]
            );
        }

        return false;
    }

    /**
     * Send Telegram photo with caption.
     */
    private function sendPhoto(
        string $token,
        string $chatId,
        string $photoUrl,
        string $caption
    ): bool {
        try {
            $response = Http::timeout(20)->post(
                "https://api.telegram.org/bot{$token}/sendPhoto",
                [
                    'chat_id' => $chatId,
                    'photo' => $photoUrl,
                    'caption' => $caption,
                ]
            );

            return $response->successful()
                && $response->json('ok') === true;

        } catch (Throwable $e) {
            return false;
        }
    }
}
