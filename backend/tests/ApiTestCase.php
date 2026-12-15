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