if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "backend/tests/ApiTestCase.php" @'
<?php

namespace Tests;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;

abstract class ApiTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUpTraits()
    {
        RefreshDatabaseState::$migrated = false;

        return parent::setUpTraits();
    }

    protected function beforeRefreshingDatabase()
    {
        if (config('database.default') !== 'mysql' || config('database.connections.mysql.database') !== 'campus_it_test') {
            throw new \RuntimeException('Stopped: tests must use the campus_it_test database');
        }
    }

    protected function makeUser(string $role, array $permissions = [], ?string $email = null): User
    {
        $user = User::create(['name' => ucfirst($role), 'email' => $email ?? "$role@test.local", 'password' => 'Secret123!']);
        $r = Role::firstOrCreate(['name' => $role]);
        foreach ($permissions as $name) {
            $r->permissions()->syncWithoutDetaching(Permission::firstOrCreate(['name' => $name])->id);
        }
        $user->roles()->attach($r->id);

        return $user->fresh();
    }

    protected function token(User $user): string
    {
        return $user->createToken('t')->plainTextToken;
    }

    protected function using(string $token): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($token);
    }
}
'@

Save-File "backend/tests/Feature/OperationsTest.php" @'
<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class OperationsTest extends ApiTestCase
{
    private const API = '/api/v1';

    private function equipment(array $o = []): int
    {
        return DB::table('equipment')->insertGetId($o + [
            'floor' => 'F1', 'name' => 'Camera', 'qty_total' => 10, 'qty_broken' => 0, 'qty_repairable' => 0,
            'note' => null, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ticket(int $techId, array $o = []): int
    {
        return DB::table('repair_tickets')->insertGetId($o + [
            'requester_type' => 'staff', 'requester_name' => 'Sok', 'item_name' => 'Printer', 'issue' => 'Jam',
            'status' => 'pending', 'received_at' => '2026-12-14', 'technician_id' => $techId,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function event(array $o = []): int
    {
        return DB::table('events')->insertGetId($o + [
            'title' => 'Poster', 'event_date' => '2030-01-01', 'due_date' => '2030-01-01', 'status' => 'planned',
            'note' => null, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function item(array $items, string $type)
    {
        return collect($items)->firstWhere('type', $type);
    }

    public function test_only_admin_can_delete_records(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician', ['assets.update']));
        $id = $this->equipment();

        $this->using($tech)->deleteJson(self::API . "/data/equipment/$id")->assertForbidden();
        $this->assertDatabaseHas('equipment', ['id' => $id]);

        $this->using($admin)->deleteJson(self::API . "/data/equipment/$id")->assertOk();
        $this->assertDatabaseMissing('equipment', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'equipment_deleted']);

        $this->using($admin)->deleteJson(self::API . '/data/unknown/1')->assertNotFound();
    }

    public function test_only_admin_can_delete_repair_tickets(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $techUser = $this->makeUser('technician', ['repairs.update']);
        $id = $this->ticket($techUser->id);

        $this->using($this->token($techUser))->deleteJson(self::API . "/repairs/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/repairs/$id")->assertOk();
        $this->assertDatabaseMissing('repair_tickets', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'repair_deleted']);
    }

    public function test_repair_edit_needs_permission_and_valid_data(): void
    {
        $tech = $this->makeUser('technician', ['repairs.update']);
        $viewer = $this->makeUser('viewer', ['repairs.view']);
        $id = $this->ticket($tech->id);
        $valid = ['requester_type' => 'staff', 'requester_name' => 'New Name', 'item_name' => 'Laptop', 'issue' => 'Screen', 'received_at' => '2026-12-14'];

        $this->using($this->token($viewer))->putJson(self::API . "/repairs/$id", $valid)->assertForbidden();

        $this->using($this->token($tech))->putJson(self::API . "/repairs/$id", $valid)->assertOk();
        $this->assertDatabaseHas('repair_tickets', ['id' => $id, 'requester_name' => 'New Name']);

        $student = ['requester_type' => 'student'] + $valid;
        $this->using($this->token($tech))->putJson(self::API . "/repairs/$id", $student)->assertUnprocessable();
    }

    public function test_dashboard_works_on_empty_database_and_hides_activity_from_non_admins(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $viewer = $this->token($this->makeUser('viewer'));

        $this->using($admin)->getJson(self::API . '/dashboard')->assertOk()
            ->assertJsonStructure(['equipment', 'floors', 'labs', 'repairs' => ['pending', 'awaiting_pickup'], 'speed', 'deadlines', 'activity', 'today'])
            ->assertJsonPath('equipment.total', 0);

        $this->using($viewer)->getJson(self::API . '/dashboard')->assertOk()->assertJsonPath('activity', []);
    }

    public function test_dashboard_counts_equipment_and_repairs(): void
    {
        $admin = $this->makeUser('admin');
        $this->equipment(['qty_total' => 10, 'qty_repairable' => 2, 'qty_broken' => 1]);
        $this->equipment(['floor' => 'F2', 'qty_total' => 5]);
        $this->ticket($admin->id);
        $this->ticket($admin->id, ['requester_type' => 'student', 'status' => 'completed']);

        $res = $this->using($this->token($admin))->getJson(self::API . '/dashboard')->assertOk();

        $this->assertEquals(15, $res->json('equipment.total'));
        $this->assertEquals(12, $res->json('equipment.working'));
        $this->assertEquals(1, $res->json('equipment.unrepairable'));
        $this->assertEquals(1, $res->json('repairs.pending'));
        $this->assertEquals(1, $res->json('repairs.awaiting_pickup'));
    }

    public function test_reports_follow_permissions_and_filters(): void
    {
        $tech = $this->makeUser('technician');
        $this->ticket($tech->id);
        $this->ticket($tech->id, ['requester_type' => 'student']);
        $viewer = $this->token($this->makeUser('viewer', ['repairs.view']));
        $admin = $this->token($this->makeUser('admin'));

        $this->using($viewer)->getJson(self::API . '/report/repairs')->assertOk();
        $this->using($viewer)->getJson(self::API . '/report/equipment')->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/report/unknown')->assertNotFound();

        $res = $this->using($viewer)->getJson(self::API . '/report/repairs?requester_type=student')->assertOk();
        $this->assertCount(1, $res->json('rows'));

        $this->using($admin)->getJson(self::API . '/report/labs?lab=LAB9')->assertUnprocessable();
    }

    public function test_equipment_report_calculates_working_quantity(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $this->equipment(['qty_total' => 10, 'qty_repairable' => 2, 'qty_broken' => 1]);
        $this->equipment(['floor' => 'F2']);

        $res = $this->using($admin)->getJson(self::API . '/report/equipment?floor=F1')->assertOk();

        $this->assertCount(1, $res->json('rows'));
        $this->assertEquals(7, $res->json('rows.0.working'));
    }

    public function test_notifications_reach_other_users_and_can_be_marked_read(): void
    {
        $tech = $this->makeUser('technician', ['events.create']);
        $admin = $this->token($this->makeUser('admin'));
        $techToken = $this->token($tech);

        $this->using($techToken)->postJson(self::API . '/data/events', [
            'title' => 'Open day poster', 'event_date' => now()->addDays(30)->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(), 'status' => 'planned',
        ])->assertCreated();

        $mine = $this->using($techToken)->getJson(self::API . '/notifications')->assertOk();
        $this->assertNotNull($this->item($mine->json('items'), 'event_created'));
        $this->assertEquals(0, $mine->json('unread'));

        $theirs = $this->using($admin)->getJson(self::API . '/notifications')->assertOk();
        $this->assertEquals(1, $theirs->json('unread'));
        $this->assertSame('Open day poster', $this->item($theirs->json('items'), 'event_created')['data']['title']);

        $this->using($admin)->postJson(self::API . '/notifications/read')->assertOk();
        $this->assertEquals(0, $this->using($admin)->getJson(self::API . '/notifications')->json('unread'));
    }

    public function test_deadline_notifications_cover_soon_and_overdue_only(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $today = now('Asia/Phnom_Penh');
        $this->event(['title' => 'Soon', 'due_date' => $today->copy()->addDay()->toDateString()]);
        $this->event(['title' => 'Late', 'due_date' => $today->copy()->subDay()->toDateString(), 'status' => 'designing']);
        $this->event(['title' => 'Finished', 'due_date' => $today->copy()->addDay()->toDateString(), 'status' => 'done']);
        $this->event(['title' => 'Far', 'due_date' => $today->copy()->addDays(10)->toDateString()]);

        $items = $this->using($admin)->getJson(self::API . '/notifications')->assertOk()->json('items');

        $this->assertCount(2, $items);
        $this->assertSame('Soon', $this->item($items, 'deadline')['data']['title']);
        $this->assertEquals(1, $this->item($items, 'deadline')['data']['days']);
        $this->assertSame('Late', $this->item($items, 'deadline_overdue')['data']['title']);
    }

    public function test_more_broken_equipment_creates_an_alert(): void
    {
        $tech = $this->token($this->makeUser('technician', ['assets.update']));
        $admin = $this->token($this->makeUser('admin'));
        $id = $this->equipment(['qty_total' => 5]);

        $this->using($tech)->putJson(self::API . "/data/equipment/$id", [
            'floor' => 'F1', 'name' => 'Camera', 'qty_total' => 5, 'qty_repairable' => 0, 'qty_broken' => 2,
        ])->assertOk();

        $alert = $this->item($this->using($admin)->getJson(self::API . '/notifications')->json('items'), 'inventory_broken');
        $this->assertNotNull($alert);
        $this->assertEquals(2, $alert['data']['increase']);
    }

    public function test_more_broken_lab_items_create_an_alert(): void
    {
        $tech = $this->token($this->makeUser('technician', ['labs.update']));
        $admin = $this->token($this->makeUser('admin'));
        $id = DB::table('lab_items')->insertGetId(['lab' => 'LAB1', 'item' => 'student_pc', 'qty_total' => 20, 'qty_broken' => 0, 'created_at' => now(), 'updated_at' => now()]);

        $this->using($tech)->putJson(self::API . "/data/labs/$id", ['lab' => 'LAB1', 'item' => 'student_pc', 'qty_total' => 20, 'qty_broken' => 3])->assertOk();

        $alert = $this->item($this->using($admin)->getJson(self::API . '/notifications')->json('items'), 'lab_broken');
        $this->assertNotNull($alert);
        $this->assertEquals(3, $alert['data']['increase']);
    }

    public function test_restore_needs_admin_password_and_an_existing_file(): void
    {
        $tech = $this->token($this->makeUser('technician'));
        $admin = $this->token($this->makeUser('admin'));
        $name = 'backup_20200101_000000.sql';

        $this->using($tech)->getJson(self::API . '/backups')->assertForbidden();
        $this->using($tech)->postJson(self::API . "/backups/$name/restore", ['password' => 'Secret123!'])->assertForbidden();
        $this->using($admin)->postJson(self::API . "/backups/$name/restore", ['password' => 'wrong'])->assertUnprocessable();
        $this->using($admin)->postJson(self::API . "/backups/$name/restore", ['password' => 'Secret123!'])->assertNotFound();
        $this->using($admin)->deleteJson(self::API . '/backups/evil.sql')->assertNotFound();
    }

    public function test_only_admin_changes_branding_and_bad_values_are_rejected(): void
    {
        $tech = $this->token($this->makeUser('technician'));
        $admin = $this->token($this->makeUser('admin'));
        $valid = ['name' => 'Test Office', 'color' => '#112233', 'khmer_font' => 'Siemreap', 'latin_font' => 'Arial', 'gradient' => true];

        $this->getJson(self::API . '/branding')->assertOk();
        $this->using($tech)->postJson(self::API . '/branding', $valid)->assertForbidden();
        $this->using($admin)->postJson(self::API . '/branding', ['latin_font' => 'Comic Sans'] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson(self::API . '/branding', ['color' => 'red'] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson(self::API . '/branding', ['logo' => 'data:text/html;base64,PHNjcmlwdD4='] + $valid)->assertUnprocessable();

        $this->using($admin)->postJson(self::API . '/branding', ['logo' => 'data:image/png;base64,iVBORw0KGgo='] + $valid)->assertOk();
        $this->getJson(self::API . '/branding')->assertJsonPath('name', 'Test Office');
        $this->assertDatabaseHas('audit_logs', ['action' => 'branding_updated']);
    }

    public function test_profile_shows_permissions_and_updates_name(): void
    {
        $tech = $this->makeUser('technician', ['repairs.view', 'assets.view']);
        $token = $this->token($tech);

        $res = $this->using($token)->getJson(self::API . '/profile')->assertOk()->assertJsonPath('is_admin', false);
        $this->assertEqualsCanonicalizing(['assets.view', 'repairs.view'], $res->json('permissions'));

        $this->using($token)->patchJson(self::API . '/profile', ['name' => ''])->assertUnprocessable();
        $this->using($token)->patchJson(self::API . '/profile', ['name' => 'Dara'])->assertOk();
        $this->assertDatabaseHas('users', ['id' => $tech->id, 'name' => 'Dara']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'profile_updated']);

        $admin = $this->token($this->makeUser('admin'));
        $this->using($admin)->getJson(self::API . '/profile')->assertJsonPath('is_admin', true);
    }

    public function test_admin_creates_users_and_changes_roles(): void
    {
        $adminUser = $this->makeUser('admin');
        $admin = $this->token($adminUser);
        $tech = $this->token($this->makeUser('technician'));
        Role::firstOrCreate(['name' => 'viewer']);
        $new = ['name' => 'New User', 'email' => 'new@test.local', 'password' => 'Secret123!', 'role' => 'viewer'];

        $this->using($tech)->postJson(self::API . '/users', $new)->assertForbidden();
        $this->using($admin)->postJson(self::API . '/users', ['password' => 'short'] + $new)->assertUnprocessable();
        $this->using($admin)->postJson(self::API . '/users', $new)->assertCreated();
        $this->using($admin)->postJson(self::API . '/users', $new)->assertUnprocessable();
        $this->postJson(self::API . '/auth/login', ['email' => 'new@test.local', 'password' => 'Secret123!'])->assertOk();

        $created = User::where('email', 'new@test.local')->first();
        $this->using($admin)->patchJson(self::API . "/users/{$created->id}/role", ['role' => 'technician'])->assertOk();
        $this->assertTrue($created->fresh()->hasRole('technician'));
        $this->using($admin)->patchJson(self::API . "/users/{$adminUser->id}/role", ['role' => 'viewer'])->assertUnprocessable();
    }

    public function test_admin_edits_role_permissions_but_not_the_admin_role(): void
    {
        $this->makeUser('admin');
        $admin = $this->token(User::where('email', 'admin@test.local')->first());
        $tech = $this->token($this->makeUser('technician'));
        $viewer = Role::firstOrCreate(['name' => 'viewer']);
        $permission = Permission::firstOrCreate(['name' => 'repairs.view']);

        $this->using($tech)->putJson(self::API . "/roles/{$viewer->id}/permissions", ['permissions' => ['repairs.view']])->assertForbidden();
        $this->using($admin)->putJson(self::API . "/roles/{$viewer->id}/permissions", ['permissions' => ['does.not.exist']])->assertUnprocessable();
        $this->using($admin)->putJson(self::API . "/roles/{$viewer->id}/permissions", ['permissions' => ['repairs.view']])->assertOk();
        $this->assertDatabaseHas('permission_role', ['role_id' => $viewer->id, 'permission_id' => $permission->id]);

        $adminRole = Role::where('name', 'admin')->first();
        $this->using($admin)->putJson(self::API . "/roles/{$adminRole->id}/permissions", ['permissions' => []])->assertUnprocessable();
    }

    public function test_admin_password_reset_revokes_the_users_tokens(): void
    {
        $adminUser = $this->makeUser('admin');
        $admin = $this->token($adminUser);
        $tech = $this->makeUser('technician');
        $techToken = $this->token($tech);

        $this->using($techToken)->getJson(self::API . '/auth/me')->assertOk();
        $this->using($admin)->patchJson(self::API . "/users/{$tech->id}/password", ['password' => 'short'])->assertUnprocessable();
        $this->using($admin)->patchJson(self::API . "/users/{$adminUser->id}/password", ['password' => 'NewSecret123!'])->assertUnprocessable();
        $this->using($admin)->patchJson(self::API . "/users/{$tech->id}/password", ['password' => 'NewSecret123!'])->assertOk();

        $this->using($techToken)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->postJson(self::API . '/auth/login', ['email' => $tech->email, 'password' => 'NewSecret123!'])->assertOk();
    }

    public function test_changing_own_password_needs_the_current_one_and_logs_out_other_devices(): void
    {
        $user = $this->makeUser('viewer');
        $phone = $this->token($user);
        $laptop = $this->token($user);
        $change = ['current_password' => 'Secret123!', 'password' => 'NewSecret123!', 'password_confirmation' => 'NewSecret123!'];

        $this->using($phone)->patchJson(self::API . '/password', ['current_password' => 'wrong'] + $change)->assertUnprocessable();
        $this->using($phone)->patchJson(self::API . '/password', $change)->assertOk();

        $this->using($laptop)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->using($phone)->getJson(self::API . '/auth/me')->assertOk();
        $this->postJson(self::API . '/auth/login', ['email' => $user->email, 'password' => 'Secret123!'])->assertUnauthorized();
        $this->postJson(self::API . '/auth/login', ['email' => $user->email, 'password' => 'NewSecret123!'])->assertOk();
    }

    public function test_inspection_updates_quantities_and_rejects_impossible_numbers(): void
    {
        $tech = $this->token($this->makeUser('technician', ['assets.update']));
        $viewer = $this->token($this->makeUser('viewer', ['assets.view']));
        $id = $this->equipment();
        $data = ['equipment_id' => $id, 'inspected_at' => '2026-12-15', 'qty_repairable' => 2, 'qty_unrepairable' => 1];

        $this->using($viewer)->postJson(self::API . '/inspections', $data)->assertForbidden();
        $this->using($tech)->postJson(self::API . '/inspections', ['qty_repairable' => 8, 'qty_unrepairable' => 5] + $data)->assertUnprocessable();
        $this->using($tech)->postJson(self::API . '/inspections', $data)->assertCreated();

        $this->assertDatabaseHas('equipment', ['id' => $id, 'qty_repairable' => 2, 'qty_broken' => 1]);
        $this->assertDatabaseHas('inspections', ['equipment_id' => $id, 'qty_working' => 7]);
    }
}
'@

Push-Location backend
php artisan config:clear
php artisan test
Pop-Location