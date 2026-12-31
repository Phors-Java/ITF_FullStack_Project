
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('calendar_reminder_logs', function (Blueprint $table) {
            $table->id();

            $table->foreignId('event_id')
                ->constrained('events')
                ->cascadeOnDelete();

            $table->string('reminder_type', 30);
            $table->date('scheduled_for');

            $table->string('recipient_type', 20);
            $table->string('recipient_chat_id', 100);

            $table->string('status', 20)->default('sent');
            $table->text('error_message')->nullable();

            $table->timestamps();

            $table->unique(
                [
                    'event_id',
                    'reminder_type',
                    'scheduled_for',
                    'recipient_type',
                    'recipient_chat_id',
                ],
                'calendar_reminder_logs_unique'
            );

            $table->index(['scheduled_for', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('calendar_reminder_logs');
    }
};
