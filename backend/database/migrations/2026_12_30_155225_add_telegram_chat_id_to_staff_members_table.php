
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('staff_members', 'telegram_chat_id')) {
            Schema::table('staff_members', function (Blueprint $table) {
                $table->string('telegram_chat_id', 100)
                    ->nullable()
                    ->unique();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('staff_members', 'telegram_chat_id')) {
            Schema::table('staff_members', function (Blueprint $table) {
                $table->dropUnique(['telegram_chat_id']);
                $table->dropColumn('telegram_chat_id');
            });
        }
    }
};
