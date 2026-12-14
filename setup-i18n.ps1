if (-not (Test-Path "web/src/shared/i18n/index.js")) { Write-Error "Create i18n/index.js first"; exit 1 }

function Update-File($path, $import, $pairs) {
    $full = Join-Path (Get-Location).Path $path
    $code = [IO.File]::ReadAllText($full)
    if ($code.Contains("i18n'")) { return }
    for ($i = 0; $i -lt $pairs.Count; $i += 2) {
        if ($code.Contains($pairs[$i])) { $code = $code.Replace($pairs[$i], $pairs[$i + 1]) }
        else { Write-Warning "Not found in ${path}: $($pairs[$i])" }
    }
    [IO.File]::WriteAllText($full, "$import`r`n$code", (New-Object Text.UTF8Encoding $false))
    Write-Host "Updated $path"
}

Update-File "web/src/App.jsx" "import { tr, lang, switchLang } from './shared/i18n'" @(
    'Welcome, {user.name}', '{tr(''Welcome'')}, {user.name}',
    '>{t}</button>', '>{tr(t)}</button>',
    '<button className="btn btn-outline-danger" onClick={logout}>Sign out</button>',
    '<div><button className="btn btn-outline-secondary me-2" onClick={switchLang}>{lang === ''km'' ? ''EN'' : ''KM''}</button><button className="btn btn-outline-danger" onClick={logout}>{tr(''Sign out'')}</button></div>'
)

$repairs = @(
    '<h5>Repair Tickets</h5>', '<h5>{tr(''Repair Tickets'')}</h5>',
    '>{label}</label>', '>{tr(label)}</label>',
    '>Add ticket</button>', '>{tr(''Add ticket'')}</button>',
    '>Complete</button>', '>{tr(''Complete'')}</button>',
    '>Returned</button>', '>{tr(''Returned'')}</button>'
)
foreach ($h in "Type","Name","Item","Issue","Date in","Status","Returned") {
    $repairs += "<th>$h</th>"
    $repairs += "<th>{tr('$h')}</th>"
}
Update-File "web/src/features/repairs/RepairsPage.jsx" "import { tr } from '../../shared/i18n'" $repairs

Update-File "web/src/shared/components/CrudPage.jsx" "import { tr } from '../i18n'" @(
    '<h5>{title}</h5>', '<h5>{tr(title)}</h5>',
    '>{f.label}</label>', '>{tr(f.label)}</label>',
    '<th key={f.name}>{f.label}</th>', '<th key={f.name}>{tr(f.label)}</th>',
    '{id ? ''Save'' : ''Add''}', '{tr(id ? ''Save'' : ''Add'')}',
    '>Cancel</button>', '>{tr(''Cancel'')}</button>',
    'placeholder="Search"', 'placeholder={tr(''Search'')}',
    '>Export CSV</button>', '>{tr(''Export CSV'')}</button>',
    '>Edit</button>', '>{tr(''Edit'')}</button>'
)