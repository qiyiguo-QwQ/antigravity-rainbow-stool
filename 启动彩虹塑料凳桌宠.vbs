Set fso = CreateObject("Scripting.FileSystemObject")
Set ws = CreateObject("WScript.Shell")
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
appDir = baseDir & "\app"
exePath = appDir & "\node_modules\electron\dist\electron.exe"
ws.CurrentDirectory = appDir
ws.Run """" & exePath & """ .", 0, False
