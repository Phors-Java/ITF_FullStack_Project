
#!/bin/sh
set -eu

cd /var/www/html

echo "========================================"
echo " MSM Laravel Database Migration"
echo "========================================"

run_stage() {
    stage="$1"
    shift

    migration_dir="/tmp/msm-migrations/$stage"

    echo ""
    echo "Starting migration stage: $stage"

    mkdir -p "$migration_dir"
    rm -f "$migration_dir"/*.php

    for migration in "$@"; do
        source_file="database/migrations/$migration"

        if [ ! -f "$source_file" ]; then
            echo "ERROR: Migration file not found: $source_file"
            exit 1
        fi

        cp "$source_file" "$migration_dir/"
    done

    php artisan migrate \
        --force \
        --realpath \
        --path="$migration_dir"

    echo "Completed migration stage: $stage"
}

# ========================================
# STAGE 1: Base tables and independent tables
# ========================================

run_stage stage1 \
    0001_01_01_000000_create_users_table.php \
    0001_01_01_000001_create_cache_table.php \
    0001_01_01_000002_create_jobs_table.php \
    2026_12_14_050955_create_personal_access_tokens_table.php \
    2026_12_14_051019_add_is_active_to_users_table.php \
    2026_12_15_114203_add_is_admin_and_last_login_to_users_table.php \
    2026_12_23_095536_create_lab_checklists_table.php \
    2026_12_25_044735_create_wifi_management_tables.php \
    2026_12_25_060000_add_typed_values_to_wifi_checks.php

# ========================================
# STAGE 2: Main application tables
# ========================================

run_stage stage2 \
    2030_01_01_000000_ensure_is_active_on_users.php \
    2030_01_02_000000_create_rbac_tables.php \
    2030_01_03_000000_create_audit_logs_table.php \
    2030_01_04_000000_create_repair_tickets_table.php \
    2030_01_05_000000_add_image_and_nullable_technician_to_repair_tickets_table.php \
    2030_01_05_000000_create_operation_tables.php \
    2030_01_06_000000_create_events_table.php \
    2030_01_07_000000_add_inspections.php \
    2030_01_08_000000_create_settings_table.php \
    2030_01_09_000000_create_notifications.php \
    2030_01_10_000000_create_user_avatars.php \
    2030_01_11_000000_create_inventory_items.php \
    2030_01_12_000000_create_staff_members.php \
    2030_01_13_000000_create_documents_tables.php \
    2030_01_14_000000_create_expenses_table.php \
    2030_01_15_000000_create_monthly_reports_tables.php \
    2030_01_16_000000_create_report_defaults_table.php

# ========================================
# STAGE 3: Migrations depending on main tables
# ========================================

run_stage stage3 \
    2026_12_25_044932_add_network_details_to_speed_logs_table.php \
    2026_12_27_073128_add_cloudinary_public_id_to_repair_tickets_table.php \
    2026_12_30_141005_add_calendar_fields_to_events_table.php \
    2026_12_30_141615_add_missing_calendar_fields_to_events_table.php \
    2026_12_30_155225_add_telegram_chat_id_to_staff_members_table.php \
    2026_12_30_155226_create_calendar_reminder_logs_table.php \
    2026_12_30_161000_add_telegram_link_fields_to_staff_members_table.php

echo ""
echo "========================================"
echo " All migration stages completed."
echo " Starting MSM Laravel server..."
echo "========================================"

exec php artisan serve --host=0.0.0.0 --port="${PORT:-10000}"
docker-entrypoint.sh