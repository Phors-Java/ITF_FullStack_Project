<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

class FooterTest extends ApiTestCase
{
    public function test_only_admin_changes_the_footer_and_values_are_validated(): void
    {
        $admin = $this->token($this->makeUser('admin'));
        $tech = $this->token($this->makeUser('technician'));
        $valid = ['text' => 'Welcome to IT Office', 'enabled' => true, 'speed' => 'normal'];

        $this->using($tech)->postJson('/api/v1/footer', $valid)->assertForbidden();
        $this->using($admin)->postJson('/api/v1/footer', ['speed' => 'warp'] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson('/api/v1/footer', ['text' => str_repeat('a', 301)] + $valid)->assertUnprocessable();
        $this->using($admin)->postJson('/api/v1/footer', $valid)->assertOk();

        $this->getJson('/api/v1/branding')
            ->assertJsonPath('footer_text', 'Welcome to IT Office')
            ->assertJsonPath('footer_enabled', '1')
            ->assertJsonPath('footer_speed', 'normal');
        $this->assertDatabaseHas('audit_logs', ['action' => 'footer_updated']);
    }

    public function test_footer_can_be_turned_off_and_emptied(): void
    {
        $admin = $this->token($this->makeUser('admin'));

        $this->using($admin)->postJson('/api/v1/footer', ['text' => '', 'enabled' => false, 'speed' => 'fast'])->assertOk();

        $this->getJson('/api/v1/branding')
            ->assertJsonPath('footer_text', '')
            ->assertJsonPath('footer_enabled', '0')
            ->assertJsonPath('footer_speed', 'fast');
    }
}