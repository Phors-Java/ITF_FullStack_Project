
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('events', 'priority')) {
            Schema::table('events', function (Blueprint $table) {
                $table->string('priority')->default('medium');
            });
        }

        if (!Schema::hasColumn('events', 'assigned_staff_id')) {
            Schema::table('events', function (Blueprint $table) {
                $table->foreignId('assigned_staff_id')
                    ->nullable()
                    ->constrained('staff_members')
                    ->nullOnDelete();
            });
        }

        if (!Schema::hasColumn('events', 'reminder_enabled')) {
            Schema::table('events', function (Blueprint $table) {
                $table->boolean('reminder_enabled')->default(true);
            });
        }
    }

    public function down(): void
    {
        Schema::table('events', function (Blueprint $table) {
            $table->dropForeign(['assigned_staff_id']);
            $table->dropColumn([
                'priority',
                'assigned_staff_id',
                'reminder_enabled',
            ]);
        });
    }
};
