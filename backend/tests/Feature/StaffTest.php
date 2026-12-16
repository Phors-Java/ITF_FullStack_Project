<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class StaffTest extends ApiTestCase
{
    private const API = '/api/v1/staff';

    private function valid(array $o = []): array
    {
        return $o + [
            'name' => 'Sok Dara', 'gender' => 'male', 'position' => 'Technician', 'institution' => 'AGA Institute',
            'date_of_birth' => '1998-05-20', 'phone' => '012 345 678', 'email' => 'sok.dara@example.com',
            'work_hours' => '08:00 - 17:00', 'start_date' => '2022-01-10',
        ];
    }

    private function png(): string
    {
        $chunk = fn (string $type, string $data) => pack('N', strlen($data)) . $type . $data . pack('N', crc32($type . $data));
        $bytes = "\x89PNG\r\n\x1a\n"
            . $chunk('IHDR', pack('NNCCCCC', 1, 1, 8, 2, 0, 0, 0))
            . $chunk('IDAT', gzcompress("\x00\xff\x00\x00"))
            . $chunk('IEND', '');

        return 'data:image/png;base64,' . base64_encode($bytes);
    }

    public function test_access_follows_permissions_and_only_admin_deletes(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['staff.view']));
        $tech = $this->token($this->makeUser('technician', ['staff.view', 'staff.create', 'staff.update']));
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API)->assertForbidden();
        $this->using($viewer)->getJson(self::API)->assertOk();
        $this->using($viewer)->postJson(self::API, $this->valid())->assertForbidden();

        $id = $this->using($tech)->postJson(self::API, $this->valid())->assertCreated()->json('id');
        $this->using($tech)->deleteJson(self::API . "/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/$id")->assertOk();

        $this->assertDatabaseMissing('staff_members', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'staff_deleted']);
    }

    public function test_bad_values_are_rejected_and_the_email_is_unique(): void
    {
        $tech = $this->token($this->makeUser('technician', ['staff.create']));
        $this->using($tech)->postJson(self::API, $this->valid())->assertCreated();

        $bad = [
            ['gender' => 'robot'], ['email' => 'not-an-email'], ['phone' => 'abc'], ['date_of_birth' => '2999-01-01'],
            ['start_date' => '10/01/2022'], ['name' => ''], ['position' => ''], ['email' => 'SOK.DARA@example.com'],
        ];
        foreach ($bad as $change) {
            $this->using($tech)->postJson(self::API, $this->valid($change))->assertUnprocessable();
        }

        $this->using($tech)->postJson(self::API, $this->valid(['email' => 'a@example.com', 'photo' => 'data:image/gif;base64,R0lGODlhAQABAAAAACw=']))->assertUnprocessable();
        $this->using($tech)->postJson(self::API, $this->valid(['email' => 'b@example.com', 'photo' => 'data:image/png;base64,' . base64_encode('not an image')]))->assertUnprocessable();
        $this->using($tech)->postJson(self::API, $this->valid(['email' => 'c@example.com', 'photo' => $this->png()]))->assertCreated();
    }

    public function test_update_keeps_the_photo_unless_a_new_one_is_sent(): void
    {
        $tech = $this->token($this->makeUser('technician', ['staff.create', 'staff.update']));
        $id = $this->using($tech)->postJson(self::API, $this->valid(['photo' => $this->png()]))->assertCreated()->json('id');
        $other = $this->using($tech)->postJson(self::API, $this->valid(['name' => 'Chan', 'email' => 'chan@example.com']))->assertCreated()->json('id');

        $this->using($tech)->putJson(self::API . "/$id", $this->valid(['name' => 'Sok Dara Updated']))->assertOk();
        $row = DB::table('staff_members')->find($id);
        $this->assertSame('Sok Dara Updated', $row->name);
        $this->assertNotNull($row->photo);

        $this->using($tech)->putJson(self::API . "/$id", $this->valid(['photo' => null]))->assertOk();
        $this->assertNull(DB::table('staff_members')->find($id)->photo);

        $this->using($tech)->putJson(self::API . "/$other", $this->valid(['name' => 'Chan']))->assertUnprocessable();
        $this->using($tech)->putJson(self::API . "/$other", $this->valid(['name' => 'Chan', 'email' => 'chan@example.com']))->assertOk();
    }

    public function test_import_adds_good_rows_and_reports_the_rest(): void
    {
        $tech = $this->token($this->makeUser('technician', ['staff.create']));
        $viewer = $this->token($this->makeUser('viewer', ['staff.view']));
        $this->using($tech)->postJson(self::API, $this->valid(['name' => 'Existing', 'email' => 'taken@example.com']))->assertCreated();

        $rows = [
            ['row' => 2] + $this->valid(['name' => 'Row Two', 'email' => 'two@example.com']),
            ['row' => 3] + $this->valid(['name' => 'Bad Gender', 'gender' => 'x', 'email' => 'three@example.com']),
            ['row' => 4] + $this->valid(['name' => 'Taken', 'email' => 'taken@example.com']),
            ['row' => 5] + $this->valid(['name' => 'Same As Row Two', 'email' => 'TWO@example.com']),
            ['row' => 6, 'name' => 'Minimal', 'gender' => 'female', 'position' => 'Assistant'],
            ['row' => 7] + $this->valid(['name' => 'Existing', 'email' => 'other@example.com']),
        ];

        $this->using($viewer)->postJson(self::API . '/import', ['rows' => $rows])->assertForbidden();
        $res = $this->using($tech)->postJson(self::API . '/import', ['rows' => $rows])->assertOk();

        $this->assertEquals(2, $res->json('created'));
        $this->assertEquals([3, 4, 5, 7], array_column($res->json('skipped'), 'row'));
        $this->assertDatabaseHas('staff_members', ['name' => 'Minimal']);
        $this->assertDatabaseMissing('staff_members', ['name' => 'Bad Gender']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'staff_imported']);

        $this->using($tech)->postJson(self::API . '/import', ['rows' => []])->assertUnprocessable();
        $this->using($tech)->postJson(self::API . '/import', ['rows' => array_fill(0, 501, $this->valid())])->assertUnprocessable();
    }
}