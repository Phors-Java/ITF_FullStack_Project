<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class MonthlyTest extends ApiTestCase
{
    private const API = '/api/v1/monthly';

    private function technician(): array
    {
        $user = $this->makeUser('technician', ['monthly.view', 'monthly.create', 'monthly.update']);

        return [$user, $this->token($user)];
    }

    private function report(array $o = []): array
    {
        return $o + [
            'submit_month' => '2026-12', 'manager_name' => 'Sok Dara', 'phone' => '096 63 77774',
            'activities' => ['Fixed a printer', '', '  Updated the website  '], 'challenges' => [], 'next_plans' => ['Buy a NAS'], 'requests' => [],
            'lunar_date' => '', 'sign_date' => 'Phnom Penh, 31 January 2026', 'signer_title' => 'Head of Office', 'signer_name' => 'Sok Dara', 'status' => 'draft',
        ];
    }

    public function test_access_follows_permissions_and_only_admin_deletes_reports(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['monthly.view']));
        [, $tech] = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API . '/reports')->assertForbidden();
        $this->using($none)->getJson(self::API . '/logs?unit=it_office&month=2026-12')->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/reports')->assertOk();
        $this->using($viewer)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertForbidden();
        $this->using($viewer)->postJson(self::API . '/logs', ['unit' => 'it_office', 'log_date' => '2026-12-01', 'description' => 'x'])->assertForbidden();

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertOk();
        $id = DB::table('monthly_reports')->value('id');
        $this->using($tech)->deleteJson(self::API . "/reports/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/reports/$id")->assertOk();

        $this->assertDatabaseMissing('monthly_reports', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_deleted']);
    }

    public function test_daily_logs_are_validated_filtered_by_unit_and_month_and_editable(): void
    {
        [, $tech] = $this->technician();
        $json = fn (array $o = []) => $o + ['unit' => 'it_office', 'log_date' => '2026-12-01', 'description' => 'Generated student cards'];

        foreach ([['unit' => 'other'], ['log_date' => '01/12/2026'], ['log_date' => '2999-01-01'], ['description' => ''], ['description' => str_repeat('a', 501)]] as $bad) {
            $this->using($tech)->postJson(self::API . '/logs', $json($bad))->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('work_logs')->count());

        $first = $this->using($tech)->postJson(self::API . '/logs', $json())->assertCreated()->json('id');
        $this->using($tech)->postJson(self::API . '/logs', $json(['log_date' => '2026-12-03', 'description' => 'Maintenance LAB1']))->assertCreated();
        $this->using($tech)->postJson(self::API . '/logs', $json(['log_date' => '2026-11-30', 'description' => 'Previous month']))->assertCreated();
        $this->using($tech)->postJson(self::API . '/logs', $json(['unit' => 'it_faculty', 'description' => 'Faculty work']))->assertCreated();

        $list = $this->using($tech)->getJson(self::API . '/logs?unit=it_office&month=2026-12')->assertOk()->json();
        $this->assertSame(['Generated student cards', 'Maintenance LAB1'], array_column($list, 'description'));
        $this->using($tech)->getJson(self::API . '/logs?unit=it_office&month=2026-13')->assertUnprocessable();

        $this->using($tech)->putJson(self::API . "/logs/$first", $json(['description' => 'Edited']))->assertOk()->assertJsonPath('description', 'Edited');
        $this->using($tech)->deleteJson(self::API . "/logs/$first")->assertOk();
        $this->assertDatabaseMissing('work_logs', ['id' => $first]);
        $this->using($tech)->deleteJson(self::API . '/logs/99999')->assertNotFound();
    }

    public function test_a_report_is_saved_cleaned_and_reloaded_with_defaults_for_the_next_month(): void
    {
        [, $tech] = $this->technician();

        $this->using($tech)->getJson(self::API . '/reports/it_office/2026-12')->assertOk()->assertJsonPath('report', null)->assertJsonPath('defaults', null);

        $saved = $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertOk();
        $this->assertSame(['Fixed a printer', 'Updated the website'], $saved->json('activities'));
        $this->assertSame([], $saved->json('challenges'));
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_created']);

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report(['activities' => ['Only this']]))->assertOk();
        $this->assertSame(1, DB::table('monthly_reports')->count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_updated']);

        $next = $this->using($tech)->getJson(self::API . '/reports/it_office/2027-01')->assertOk();
        $this->assertNull($next->json('report'));
        $this->assertSame('Sok Dara', $next->json('defaults.manager_name'));
        $this->assertSame('Head of Office', $next->json('defaults.signer_title'));

        $this->using($tech)->putJson(self::API . '/reports/it_faculty/2026-12', $this->report())->assertOk();
        $this->assertSame(2, DB::table('monthly_reports')->count());
        $this->using($tech)->getJson(self::API . '/reports')->assertOk()->assertJsonCount(2);
    }

    public function test_bad_report_values_and_bad_urls_are_rejected(): void
    {
        [, $tech] = $this->technician();
        $url = self::API . '/reports/it_office/2026-12';

        foreach ([
            ['status' => 'maybe'], ['manager_name' => ''], ['submit_month' => '2026-13'], ['submit_month' => 'next month'],
            ['activities' => 'not a list'], ['activities' => array_fill(0, 101, 'x')], ['activities' => [str_repeat('a', 1001)]], ['phone' => str_repeat('1', 31)],
        ] as $bad) {
            $this->using($tech)->putJson($url, $this->report($bad))->assertUnprocessable();
        }
        $missing = $this->report();
        unset($missing['requests']);
        $this->using($tech)->putJson($url, $missing)->assertUnprocessable();
        $this->assertSame(0, DB::table('monthly_reports')->count());

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-13', $this->report())->assertNotFound();
        $this->using($tech)->putJson(self::API . '/reports/stranger/2026-12', $this->report())->assertNotFound();
        $this->using($tech)->getJson(self::API . '/reports/it_office/December')->assertNotFound();
    }

    public function test_a_final_report_can_only_be_changed_by_an_admin(): void
    {
        [, $tech] = $this->technician();
        $admin = $this->token($this->makeUser('admin'));
        $creator = $this->token($this->makeUser('assistant', ['monthly.view', 'monthly.update']));
        $url = self::API . '/reports/it_office/2026-12';

        $this->using($creator)->putJson($url, $this->report())->assertForbidden();
        $this->using($tech)->putJson($url, $this->report(['status' => 'final']))->assertOk();

        $this->using($tech)->putJson($url, $this->report(['activities' => ['Changed after final']]))->assertForbidden();
        $this->assertStringNotContainsString('Changed after final', (string) DB::table('monthly_reports')->value('activities'));

        $this->using($admin)->putJson($url, $this->report(['status' => 'draft']))->assertOk()->assertJsonPath('status', 'draft');
        $this->using($tech)->putJson($url, $this->report(['activities' => ['Now allowed']]))->assertOk();
    }

    public function test_suggestions_count_the_work_done_in_the_month(): void
    {
        [$user, $tech] = $this->technician();
        $ticket = fn (string $type, ?string $done, ?string $returned = null) => DB::table('repair_tickets')->insert([
            'requester_type' => $type, 'requester_name' => 'Sok', 'item_name' => 'Printer', 'issue' => 'Jam', 'status' => $done ? 'completed' : 'pending',
            'received_at' => '2026-12-01', 'completed_at' => $done, 'returned_at' => $returned, 'technician_id' => $user->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $ticket('staff', '2026-12-05');
        $ticket('staff', '2026-12-06');
        $ticket('student', '2026-12-07', '2026-12-09');
        $ticket('lecturer', '2026-11-30');
        $ticket('staff', null);

        $res = $this->using($tech)->getJson(self::API . '/suggestions?month=2026-12')->assertOk()
            ->assertJsonStructure(['repairs', 'documents_in', 'documents_out', 'expenses', 'inspections', 'inventory_purchases']);

        $this->assertEquals(3, $res->json('repairs.completed'));
        $this->assertEquals(2, $res->json('repairs.staff'));
        $this->assertEquals(0, $res->json('repairs.lecturer'));
        $this->assertEquals(1, $res->json('repairs.student'));
        $this->assertEquals(1, $res->json('repairs.returned'));

        $this->using($tech)->getJson(self::API . '/suggestions?month=2026-13')->assertUnprocessable();
        $this->using($this->token($this->makeUser('guest')))->getJson(self::API . '/suggestions?month=2026-12')->assertForbidden();
    }
}