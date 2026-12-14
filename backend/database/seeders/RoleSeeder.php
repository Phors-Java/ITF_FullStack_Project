<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;

class RoleSeeder extends Seeder
{
    public function run(): void
    {
        $admin = Role::firstOrCreate(['name' => 'admin']);
        $tech = Role::firstOrCreate(['name' => 'technician']);
        $viewer = Role::firstOrCreate(['name' => 'viewer']);

        foreach (['repairs', 'assets', 'labs', 'speed_logs'] as $module) {
            foreach (['view', 'create', 'update'] as $action) {
                $p = Permission::firstOrCreate(['name' => "$module.$action"]);
                $tech->permissions()->syncWithoutDetaching($p->id);
                if ($action === 'view') {
                    $viewer->permissions()->syncWithoutDetaching($p->id);
                }
            }
        }

        User::where('email', 'admin@example.com')->firstOrFail()->roles()->syncWithoutDetaching($admin->id);

        User::firstOrCreate(['email' => 'tech@example.com'], ['name' => 'Tech', 'password' => 'ChangeMe123!'])
            ->roles()->syncWithoutDetaching($tech->id);
    }
}