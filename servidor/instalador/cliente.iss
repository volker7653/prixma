; Prixma Art - Instalador del CLIENTE para Windows (Inno Setup 6)
#ifndef VersionApp
  #define VersionApp "1.0"
#endif
[Setup]
AppId={{2B9F6A10-8C4E-4E57-A1D3-6C7B9E0F4A52}
AppName=Prixma Art Cliente
AppVersion={#VersionApp}
AppVerName=Prixma Art Cliente {#VersionApp}
AppPublisher=Prixma Art
AppComments=Software de ventas, inventario y contabilidad
DefaultDirName={autopf}\Prixma Art Cliente
DefaultGroupName=Prixma Art
DisableProgramGroupPage=yes
OutputDir=salida
OutputBaseFilename=Prixma-Cliente-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
UninstallDisplayName=Prixma Art Cliente - Software de ventas, inventario y contabilidad

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Messages]
es.WelcomeLabel1=Prixma Art
es.WelcomeLabel2=Software de ventas, inventario y contabilidad.%n%nEste asistente instala el CLIENTE: se conecta al servidor de tu empresa y abre el programa en su propia ventana.%n%nNecesitas la IP y el puerto del servidor (por ejemplo 192.168.1.10 y 8080). Los ve quien instaló el servidor al terminar la instalación.
es.FinishedLabel=Prixma Art Cliente quedó instalado. Ábrelo desde el acceso directo del escritorio.

[Tasks]
Name: "escritorio"; Description: "Crear acceso directo en el escritorio"

[Files]
Source: "..\dist\prixma-cliente-windows-x64.exe"; DestDir: "{app}"; DestName: "prixma-cliente.exe"; Flags: ignoreversion
Source: "..\LEEME-CLIENTE.txt"; DestDir: "{app}"; DestName: "LEEME.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\Prixma Art"; Filename: "{app}\prixma-cliente.exe"
Name: "{group}\Cambiar el servidor"; Filename: "{app}\prixma-cliente.exe"; Parameters: "--cambiar"
Name: "{autodesktop}\Prixma Art"; Filename: "{app}\prixma-cliente.exe"; Tasks: escritorio

[Run]
Filename: "{app}\prixma-cliente.exe"; Parameters: "--servidor ""{code:Servidor}"""; Description: "Abrir Prixma Art ahora"; Flags: postinstall nowait skipifsilent

[Code]
var
  Pag: TInputQueryWizardPage;

procedure InitializeWizard;
begin
  Pag := CreateInputQueryPage(wpSelectDir, 'Servidor de tu empresa',
    'IP y puerto del servidor Prixma Art',
    'Escribe la IP y el puerto que muestra el servidor (por ejemplo 192.168.1.10 y 8080). Después puedes cambiarlos desde el menú Inicio: Prixma Art, Cambiar el servidor.');
  Pag.Add('IP del servidor:', False);
  Pag.Add('Puerto:', False);
  Pag.Edits[0].Text := ExpandConstant('{param:IP|}');
  Pag.Edits[1].Text := ExpandConstant('{param:PUERTO|8080}');
end;

function Servidor(Param: String): String;
begin
  Result := Trim(Pag.Edits[0].Text) + ':' + Trim(Pag.Edits[1].Text);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: Integer;
begin
  Result := True;
  if CurPageID = Pag.ID then
  begin
    P := StrToIntDef(Trim(Pag.Edits[1].Text), 0);
    if (Length(Trim(Pag.Edits[0].Text)) < 3) or (Pos('"', Pag.Edits[0].Text) > 0) or (Pos(':', Pag.Edits[0].Text) > 0) then
    begin
      MsgBox('Escribe la IP del servidor, por ejemplo 192.168.1.10 (sin el puerto).', mbError, MB_OK);
      Result := False; Exit;
    end;
    if (P < 1) or (P > 65535) then
    begin
      MsgBox('Escribe un puerto válido (recomendado: 8080).', mbError, MB_OK);
      Result := False;
    end;
  end;
end;
