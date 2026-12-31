<?php

namespace App\Modules\Staff\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TelegramWebhookController extends Controller
{
    /**
     * Receive Telegram updates.
     */
    public function handle(Request $request)
    {
        $secret = (string) config('services.telegram.webhook_secret');
        $providedSecret = (string) $request->header(
            'X-Telegram-Bot-Api-Secret-Token',
            ''
        );

        if (
            $secret === '' ||
            $providedSecret === '' ||
            ! hash_equals($secret, $providedSecret)
        ) {
            return response()->json([
                'message' => 'Unauthorized',
            ], 403);
        }

        $message = $request->input('message');

        if (! is_array($message)) {
            return response()->json(['ok' => true]);
        }

        // Only accept private chats.
        $chat = $message['chat'] ?? [];

        if (($chat['type'] ?? '') !== 'private') {
            return response()->json(['ok' => true]);
        }

        $chatId = (string) ($chat['id'] ?? '');
        $text = trim((string) ($message['text'] ?? ''));

        if ($chatId === '' || $text === '') {
            return response()->json(['ok' => true]);
        }

        // Accept /start TOKEN only.
        if (! preg_match(
            '/^\/start(?:@\w+)?\s+([a-f0-9]{64})$/i',
            $text,
            $matches
        )) {
            return response()->json(['ok' => true]);
        }

        $tokenHash = hash('sha256', $matches[1]);

        $staff = DB::table('staff_members')
            ->where('telegram_link_token', $tokenHash)
            ->whereNotNull('telegram_link_expires_at')
            ->where('telegram_link_expires_at', '>', now())
            ->first();

        if (! $staff) {
            $this->sendMessage(
                $chatId,
                '❌ Link មិនត្រឹមត្រូវ ឬផុតកំណត់ហើយ។ សូមទាក់ទង Admin ដើម្បីបង្កើត Link ថ្មី។'
            );

            return response()->json(['ok' => true]);
        }

        // Do not allow one Telegram account to link to multiple staff.
        $alreadyLinked = DB::table('staff_members')
            ->where('telegram_chat_id', $chatId)
            ->where('id', '!=', $staff->id)
            ->exists();

        if ($alreadyLinked) {
            $this->sendMessage(
                $chatId,
                '❌ Telegram Account នេះត្រូវបានភ្ជាប់ជាមួយ Staff ផ្សេងរួចហើយ។ សូមទាក់ទង Admin។'
            );

            return response()->json(['ok' => true]);
        }

        try {
            DB::table('staff_members')
                ->where('id', $staff->id)
                ->where('telegram_link_token', $tokenHash)
                ->update([
                    'telegram_chat_id' => $chatId,
                    'telegram_link_token' => null,
                    'telegram_link_expires_at' => null,
                    'updated_at' => now(),
                ]);
        } catch (\Throwable $e) {
            Log::error('Telegram staff linking failed', [
                'staff_id' => $staff->id,
                'error' => $e->getMessage(),
            ]);

            $this->sendMessage(
                $chatId,
                '❌ មិនអាចភ្ជាប់ Telegram បានទេ។ សូមទាក់ទង Admin។'
            );

            return response()->json(['ok' => true]);
        }

        $this->sendMessage(
            $chatId,
            "✅ Telegram បានភ្ជាប់ជោគជ័យ!\n\nសួស្តី {$staff->name}។ អ្នកនឹងទទួល Calendar Reminder ពី MSM នៅទីនេះ។"
        );

        Log::info('Staff Telegram account linked', [
            'staff_id' => $staff->id,
        ]);

        return response()->json(['ok' => true]);
    }

    /**
     * Send a Telegram confirmation message.
     */
    private function sendMessage(string $chatId, string $text): void
    {
        $token = (string) config('services.telegram.bot_token');

        if ($token === '') {
            Log::warning('Telegram linking reply skipped: bot token missing');
            return;
        }

        try {
            $response = Http::timeout(15)->post(
                "https://api.telegram.org/bot{$token}/sendMessage",
                [
                    'chat_id' => $chatId,
                    'text' => $text,
                ]
            );

            if (! $response->successful() || ! $response->json('ok')) {
                Log::warning('Telegram linking reply failed', [
                    'status' => $response->status(),
                    'response' => $response->json(),
                ]);
            }
        } catch (\Throwable $e) {
            Log::error('Telegram linking reply error', [
                'error' => $e->getMessage(),
            ]);
        }
    }
}
