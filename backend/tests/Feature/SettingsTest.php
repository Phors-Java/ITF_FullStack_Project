<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class SettingsTest extends ApiTestCase
{
    private const API = '/api/v1';

    public function test_sessions_show_only_own_devices_and_one_can_be_signed_out(): void
    {
        $user = $this->makeUser('viewer');
        $other = $this->makeUser('technician');
        $phone = $this->token($user);
        $laptop = $this->token($user);
        $this->token($other);

        $tokens = $this->using($phone)->getJson(self::API . '/sessions')->assertOk()->json('tokens');
        $this->assertCount(2, $tokens);
        $this->assertCount(1, array_filter($tokens, fn ($t) => $t['current']));
        $laptopId = array_values(array_filter($tokens, fn ($t) => ! $t['current']))[0]['id'];
        $currentId = array_values(array_filter($tokens, fn ($t) => $t['current']))[0]['id'];

        $this->using($phone)->deleteJson(self::API . '/sessions/' . $other->tokens()->first()->id)->assertNotFound();
        $this->using($phone)->deleteJson(self::API . "/sessions/$currentId")->assertUnprocessable();
        $this->using($phone)->deleteJson(self::API . "/sessions/$laptopId")->assertOk();

        $this->using($laptop)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->using($phone)->getJson(self::API . '/auth/me')->assertOk();
        $this->assertSame(1, $other->tokens()->count());
    }

    public function test_signing_out_other_devices_keeps_the_current_one(): void
    {
        $user = $this->makeUser('viewer');
        $a = $this->token($user);
        $b = $this->token($user);
        $c = $this->token($user);

        $this->using($a)->postJson(self::API . '/sessions/revoke-others')->assertOk()->assertJsonPath('revoked', 2);

        $this->using($a)->getJson(self::API . '/auth/me')->assertOk();
        $this->using($b)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->using($c)->getJson(self::API . '/auth/me')->assertUnauthorized();
        $this->assertDatabaseHas('audit_logs', ['action' => 'sessions_revoked_others']);
    }

    public function test_recent_sign_ins_come_from_the_audit_log(): void
    {
        $user = $this->makeUser('viewer');
        $token = $this->postJson(self::API . '/auth/login', ['email' => $user->email, 'password' => 'Secret123!'])->assertOk()->json('token');

        $logins = $this->using($token)->getJson(self::API . '/sessions')->assertOk()->json('logins');

        $this->assertCount(1, $logins);
        $this->assertArrayHasKey('ip', $logins[0]);
    }

    public function test_only_admin_changes_report_defaults_and_monthly_users_may_read_them(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician', ['monthly.view']));
        $none = $this->token($this->makeUser('guest'));
        $data = ['manager_name' => 'Sok Dara', 'phone' => '096 63 77774', 'signer_title' => 'Head of Office', 'signer_name' => 'Sok Dara'];
        $url = self::API . '/settings/report-defaults';

        $this->using($tech)->putJson("$url/it_office", $data)->assertForbidden();
        $this->using($admin)->putJson("$url/stranger", $data)->assertNotFound();
        $this->using($admin)->putJson("$url/it_office", ['manager_name' => str_repeat('a', 151)] + $data)->assertUnprocessable();
        $this->using($admin)->putJson("$url/it_office", $data)->assertOk();
        $this->using($admin)->putJson("$url/it_office", ['phone' => null] + $data)->assertOk();
        $this->assertSame(1, DB::table('report_defaults')->count());

        $read = $this->using($tech)->getJson($url)->assertOk();
        $this->assertSame('Sok Dara', $read->json('it_office.manager_name'));
        $this->assertNull($read->json('it_office.phone'));
        $this->assertSame([], $read->json('it_faculty'));
        $this->using($none)->getJson($url)->assertForbidden();
        $this->assertDatabaseHas('audit_logs', ['action' => 'report_defaults_updated']);
    }

    public function test_system_information_is_for_admins_only(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));

        $this->using($tech)->getJson(self::API . '/system')->assertForbidden();
        $res = $this->using($admin)->getJson(self::API . '/system')->assertOk()
            ->assertJsonStructure(['app', 'environment', 'debug', 'laravel', 'php', 'database', 'timezone', 'server_time', 'disk_free_mb']);
        $this->assertTrue($res->json('database'));
    }

    public function test_resetting_the_appearance_and_removing_the_logo_are_admin_only(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));
        foreach (['name' => 'My Office', 'color' => '#112233', 'logo' => 'data:image/png;base64,iVBORw0KGgo=', 'footer_text' => 'Hello'] as $key => $value) {
            DB::table('settings')->insert(['key' => $key, 'value' => $value]);
        }

        $this->using($tech)->deleteJson(self::API . '/branding/logo')->assertForbidden();
        $this->using($tech)->postJson(self::API . '/branding/reset')->assertForbidden();

        $this->using($admin)->deleteJson(self::API . '/branding/logo')->assertOk();
        $this->assertDatabaseMissing('settings', ['key' => 'logo']);
        $this->assertDatabaseHas('settings', ['key' => 'name']);

        $this->using($admin)->postJson(self::API . '/branding/reset')->assertOk();
        $this->assertDatabaseMissing('settings', ['key' => 'name']);
        $this->assertDatabaseMissing('settings', ['key' => 'color']);
        $this->assertDatabaseHas('settings', ['key' => 'footer_text']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'branding_reset']);
    }
}