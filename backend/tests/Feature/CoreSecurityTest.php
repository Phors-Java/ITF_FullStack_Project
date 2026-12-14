<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CoreSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUpTraits()
    {
        \Illuminate\Foundation\Testing\RefreshDatabaseState::$migrated = false;

        return parent::setUpTraits();
    }

    protected function beforeRefreshingDatabase()
    {
        if (config('database.connections.mysql.database') !== 'campus_it_test') {
            throw new \RuntimeException('Stopped: tests must use campus_it_test');
        }
    }

    private function makeUser(string $role, array $permissions = []): User
    {
        $user = User::create(['name' => $role, 'email' => "$role@test.local", 'password' => 'Secret123!']);
        $r = Role::firstOrCreate(['name' => $role]);
        foreach ($permissions as $name) {
            $r->permissions()->syncWithoutDetaching(Permission::firstOrCreate(['name' => $name])->id);
        }
        $user->roles()->attach($r->id);

        return $user->fresh();
    }

    private function using(string $token): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($token);
    }

    private function login(string $email, string $password)
    {
        return $this->postJson('/api/v1/auth/login', compact('email', 'password'));
    }

    public function test_active_user_can_log_in(): void
    {
        $this->makeUser('admin');

        $this->login('admin@test.local', 'Secret123!')->assertOk()->assertJsonStructure(['token']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'login']);
    }

    public function test_wrong_password_and_disabled_user_are_rejected(): void
    {
        $user = $this->makeUser('viewer');
        $this->login($user->email, 'wrong-password')->assertUnauthorized();

        $user->forceFill(['is_active' => false])->save();
        $this->login($user->email, 'Secret123!')->assertUnauthorized();
    }

    public function test_turning_a_user_off_blocks_their_token_immediately(): void
    {
        $admin = $this->makeUser('admin')->createToken('t')->plainTextToken;
        $tech = $this->makeUser('technician');
        $token = $tech->createToken('t')->plainTextToken;
        $this->using($token)->getJson('/api/v1/auth/me')->assertOk();

        $this->using($admin)->patchJson("/api/v1/users/{$tech->id}/active", ['is_active' => false])->assertOk();

        $this->using($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->assertDatabaseHas('audit_logs', ['action' => 'user_off']);
    }

    public function test_only_admin_manages_users_and_cannot_disable_self(): void
    {
        $admin = $this->makeUser('admin');
        $tech = $this->makeUser('technician')->createToken('t')->plainTextToken;

        $this->using($tech)->getJson('/api/v1/users')->assertForbidden();
        $this->using($tech)->patchJson("/api/v1/users/{$admin->id}/active", ['is_active' => false])->assertForbidden();
        $this->using($admin->createToken('t')->plainTextToken)
            ->patchJson("/api/v1/users/{$admin->id}/active", ['is_active' => false])->assertStatus(422);
    }

    public function test_repair_creation_follows_permissions(): void
    {
        $viewer = $this->makeUser('viewer')->createToken('t')->plainTextToken;
        $tech = $this->makeUser('technician', ['repairs.create'])->createToken('t')->plainTextToken;
        $data = ['requester_type' => 'staff', 'requester_name' => 'Sok', 'item_name' => 'Printer', 'issue' => 'Paper jam', 'received_at' => '2026-12-14'];

        $this->using($viewer)->postJson('/api/v1/repairs', $data)->assertForbidden();
        $this->using($tech)->postJson('/api/v1/repairs', $data)->assertCreated();
    }

    public function test_broken_quantity_cannot_exceed_total(): void
    {
        $admin = $this->makeUser('admin')->createToken('t')->plainTextToken;

        $this->using($admin)
            ->postJson('/api/v1/data/equipment', ['floor' => '1', 'name' => 'CCTV', 'qty_total' => 2, 'qty_broken' => 3])
            ->assertUnprocessable()->assertJsonValidationErrors('qty_broken');
    }
}