# PyInstaller recipe: `pyinstaller launcher.spec` → dist/launcher/launcher.exe and its _internal folder.
# The ui folder, brand.json and icon.png are put next to the program by the builder, not packed inside.
a = Analysis(['launcher.py'], hiddenimports=['webview.platforms.edgechromium'], excludes=['tkinter'])
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='launcher', console=False, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, name='launcher', upx=False)
