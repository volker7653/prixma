; Prixma Art - Instalador del SERVIDOR para Windows (Inno Setup 6)
#ifndef VersionApp
  #define VersionApp "1.0"
#endif
[Setup]
AppId={{7D3C1E2A-4B6F-4F0A-9C21-5A8E1B2C3D41}
AppName=Prixma Art Servidor
AppVersion={#VersionApp}
AppVerName=Prixma Art Servidor {#VersionApp}
AppPublisher=Prixma Art
AppComments=Software de ventas, inventario y contabilidad
DefaultDirName={autopf}\Prixma Art Servidor
DefaultGroupName=Prixma Art
DisableProgramGroupPage=yes
OutputDir=salida
OutputBaseFilename=Prixma-Servidor-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
UninstallDisplayName=Prixma Art Servidor - Software de ventas, inventario y contabilidad

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Messages]
es.WelcomeLabel1=Prixma Art
es.WelcomeLabel2=Software de ventas, inventario y contabilidad.%n%nEste asistente instala el SERVIDOR: guarda los datos de tu empresa en este equipo y permite que los demás equipos y celulares de tu red se conecten.%n%nAl abrir el programa por primera vez te pedirá el nombre de tu empresa, el logo y los datos necesarios.
es.FinishedLabel=Prixma Art quedó instalado y funcionando en este equipo.%n%nLos datos se guardan en C:\ProgramData\PrixmaArt\datos (con respaldos diarios automáticos).

[Tasks]
Name: "firewall"; Description: "Permitir el acceso desde otros equipos y celulares (abre el puerto en el Firewall de Windows)"
Name: "escritorio"; Description: "Crear acceso directo en el escritorio"

[Files]
Source: "..\dist\prixma-servidor-windows-x64.exe"; DestDir: "{app}"; DestName: "prixma-servidor.exe"; Flags: ignoreversion
Source: "..\dist\prixma-servidor-windows-x64.exe"; DestDir: "{tmp}"; Flags: dontcopy
Source: "..\LEEME-SERVIDOR.txt"; DestDir: "{app}"; DestName: "LEEME.txt"; Flags: ignoreversion

[INI]
Filename: "{app}\Prixma Art.url"; Section: "InternetShortcut"; Key: "URL"; String: "http://{code:Host}:{code:Puerto}/"
Filename: "{app}\Instalar en el celular.url"; Section: "InternetShortcut"; Key: "URL"; String: "http://{code:Host}:{code:Puerto}/celular"
Filename: "{autodesktop}\Prixma Art.url"; Section: "InternetShortcut"; Key: "URL"; String: "http://{code:Host}:{code:Puerto}/"; Tasks: escritorio

[Icons]
Name: "{group}\Prixma Art"; Filename: "{app}\Prixma Art.url"
Name: "{group}\Instalar en el celular (QR)"; Filename: "{app}\Instalar en el celular.url"
Name: "{group}\Leeme"; Filename: "{app}\LEEME.txt"

[Run]
Filename: "{app}\prixma-servidor.exe"; Parameters: "--configurar --datos ""{commonappdata}\PrixmaArt\datos"" --clave ""{code:Clave}"""; Flags: runhidden waituntilterminated; StatusMsg: "Guardando la clave de la base de datos..."
Filename: "{app}\prixma-servidor.exe"; Parameters: "--instalar-servicio --puerto {code:Puerto} --ip {code:Ip} --datos ""{commonappdata}\PrixmaArt\datos"""; Flags: runhidden waituntilterminated; StatusMsg: "Instalando el servidor como servicio de Windows..."
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""Prixma Art"""; Flags: runhidden waituntilterminated; Tasks: firewall
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""Prixma Art"" dir=in action=allow protocol=TCP localport={code:Puerto}"; Flags: runhidden waituntilterminated; Tasks: firewall; StatusMsg: "Abriendo el puerto en el Firewall..."
Filename: "http://{code:Host}:{code:Puerto}/"; Description: "Abrir Prixma Art y configurar mi empresa"; Flags: shellexec postinstall skipifsilent
Filename: "http://{code:Host}:{code:Puerto}/celular"; Description: "Ver la dirección recomendada y el código QR para el celular"; Flags: shellexec postinstall skipifsilent

[UninstallRun]
Filename: "schtasks"; Parameters: "/End /TN PrixmaArt"; Flags: runhidden; RunOnceId: "EndTask"
Filename: "taskkill"; Parameters: "/F /IM prixma-servidor.exe"; Flags: runhidden; RunOnceId: "Kill"
Filename: "schtasks"; Parameters: "/Delete /F /TN PrixmaArt"; Flags: runhidden; RunOnceId: "DelTask"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""Prixma Art"""; Flags: runhidden; RunOnceId: "DelFw"

[Code]
var
  Pag: TInputQueryWizardPage;
  IpRec: String;

function IpValida(T: String): Boolean;
var
  I, N, Partes: Integer;
  Act: String;
begin
  Result := False; Partes := 0; Act := '';
  T := T + '.';
  for I := 1 to Length(T) do
  begin
    if T[I] = '.' then
    begin
      if (Act = '') or (Length(Act) > 3) then Exit;
      N := StrToIntDef(Act, -1);
      if (N < 0) or (N > 255) then Exit;
      Partes := Partes + 1; Act := '';
    end
    else if (T[I] >= '0') and (T[I] <= '9') then Act := Act + T[I]
    else Exit;
  end;
  Result := Partes = 4;
end;

procedure BuscarIpRecomendada;
var
  R: Integer;
  L: TArrayOfString;
  P: Integer;
begin
  IpRec := '';
  try
    ExtractTemporaryFile('prixma-servidor-windows-x64.exe');
    if Exec(ExpandConstant('{cmd}'), '/C ""' + ExpandConstant('{tmp}\prixma-servidor-windows-x64.exe') + '" --listar-ip > "' + ExpandConstant('{tmp}\ips.txt') + '""', '', SW_HIDE, ewWaitUntilTerminated, R) then
      if LoadStringsFromFile(ExpandConstant('{tmp}\ips.txt'), L) and (GetArrayLength(L) > 0) then
      begin
        P := Pos('|', L[0]);
        if P > 1 then IpRec := Copy(L[0], 1, P - 1);
      end;
  except
  end;
end;

procedure InitializeWizard;
var
  Txt: String;
begin
  BuscarIpRecomendada;
  if IpRec <> '' then Txt := 'IP recomendada para este equipo: ' + IpRec else Txt := 'No se detectó una red en este equipo';
  Pag := CreateInputQueryPage(wpSelectDir, 'Conexión y seguridad',
    'Puerto, IP del servidor y clave de la base de datos',
    'Puerto recomendado: 8080. ' + Txt + '. Usa 0.0.0.0 para que el servidor escuche en todas las redes (lo más simple). Fija esa IP en tu router para que no cambie. La clave protege los datos y se pide una vez en cada equipo que se conecte: anótala en un lugar seguro.');
  Pag.Add('Puerto de conexión:', False);
  Pag.Add('IP donde escucha el servidor (0.0.0.0 = todas las redes):', False);
  Pag.Add('Clave de la base de datos (mínimo 8 caracteres):', True);
  Pag.Add('Repite la clave:', True);
  Pag.Edits[0].Text := ExpandConstant('{param:PUERTO|8080}');
  Pag.Edits[1].Text := ExpandConstant('{param:IP|0.0.0.0}');
  Pag.Edits[2].Text := ExpandConstant('{param:CLAVE|}');
  Pag.Edits[3].Text := ExpandConstant('{param:CLAVE|}');
end;

function Puerto(Param: String): String;
begin
  Result := Trim(Pag.Edits[0].Text);
end;

function Ip(Param: String): String;
begin
  Result := Trim(Pag.Edits[1].Text);
end;

function Host(Param: String): String;
begin
  if Trim(Pag.Edits[1].Text) = '0.0.0.0' then Result := 'localhost' else Result := Trim(Pag.Edits[1].Text);
end;

function Clave(Param: String): String;
begin
  Result := Pag.Edits[2].Text;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: Integer;
begin
  Result := True;
  if CurPageID = Pag.ID then
  begin
    P := StrToIntDef(Trim(Pag.Edits[0].Text), 0);
    if (P < 1024) or (P > 65535) then
    begin
      MsgBox('Escribe un puerto entre 1024 y 65535 (recomendado: 8080).', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not IpValida(Trim(Pag.Edits[1].Text)) then
    begin
      MsgBox('Escribe una IP válida, por ejemplo 192.168.1.10, o 0.0.0.0 para todas las redes.', mbError, MB_OK);
      Result := False; Exit;
    end;
    if Length(Pag.Edits[2].Text) < 8 then
    begin
      MsgBox('La clave debe tener al menos 8 caracteres.', mbError, MB_OK);
      Result := False; Exit;
    end;
    if Pos('"', Pag.Edits[2].Text) > 0 then
    begin
      MsgBox('La clave no puede llevar comillas dobles.', mbError, MB_OK);
      Result := False; Exit;
    end;
    if Pag.Edits[2].Text <> Pag.Edits[3].Text then
    begin
      MsgBox('Las claves no coinciden.', mbError, MB_OK);
      Result := False; Exit;
    end;
  end;
end;
