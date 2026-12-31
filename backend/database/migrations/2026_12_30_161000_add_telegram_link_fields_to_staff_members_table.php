<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff_members', function (Blueprint $table) {
            if (!Schema::hasColumn('staff_members', 'telegram_link_token')) {
                $table->string('telegram_link_token', 64)
                    ->nullable()
                    ->unique();
            }

            if (!Schema::hasColumn('staff_members', 'telegram_link_expires_at')) {
                $table->timestamp('telegram_link_expires_at')
                    ->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('staff_members', function (Blueprint $table) {
            if (Schema::hasColumn('staff_members', 'telegram_link_token')) {
                $table->dropUnique(['telegram_link_token']);
                $table->dropColumn('telegram_link_token');
            }

            if (Schema::hasColumn('staff_members', 'telegram_link_expires_at')) {
                $table->dropColumn('telegram_link_expires_at');
            }
        });
    }
};