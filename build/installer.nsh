; Tampilan installer & uninstaller Baseup (di-include electron-builder sebelum MUI2).
; Gambar sidebar/header dibuat oleh: pnpm brand  ->  assets/brand/installer/

; Warna halaman Selamat Datang/Selesai & header: mode gelap situs web Baseup
; (--background #0e0e0e, --foreground #f2f2f2), sama untuk installer & uninstaller.
!define MUI_BGCOLOR "0E0E0E"
!define MUI_TEXTCOLOR "F2F2F2"
; Checkbox "Buka Baseup sekarang" ber-tema Windows mengabaikan warna teks (selalu
; hitam = tak terbaca di latar gelap); kontrol klasik memakai MUI_TEXTCOLOR.
!define MUI_FORCECLASSICCONTROLS

!ifndef BUILD_UNINSTALLER
  ; ---------- Installer ----------
  !define MUI_WELCOMEPAGE_TITLE "Selamat datang di Baseup"
  !define MUI_WELCOMEPAGE_TEXT "Baseup mencadangkan database dan folder Anda secara otomatis, ke komputer ini, server (SMB/SFTP), atau cloud S3.$\r$\n$\r$\nWizard ini akan memasang Baseup ${VERSION} di komputer Anda. Sebaiknya tutup aplikasi lain sebelum melanjutkan."

  !define MUI_FINISHPAGE_TITLE "Baseup siap dipakai"
  !define MUI_FINISHPAGE_TEXT "Baseup sudah terpasang di komputer ini.$\r$\n$\r$\nBuka aplikasinya untuk membuat jadwal backup pertama Anda."
  !define MUI_FINISHPAGE_RUN_TEXT "Buka Baseup sekarang"

  ; electron-builder tidak menampilkan halaman Selamat Datang tanpa macro ini
  !macro customWelcomePage
    !insertmacro skipPageIfUpdated
    !insertmacro MUI_PAGE_WELCOME
  !macroend
!else
  ; ---------- Uninstaller ----------
  !define MUI_WELCOMEPAGE_TITLE "Hapus Baseup"
  !define MUI_WELCOMEPAGE_TEXT "Wizard ini akan menghapus Baseup dari komputer Anda.$\r$\n$\r$\nJadwal backup yang berjalan akan berhenti. File hasil backup yang sudah tersimpan di tujuan (lokal, SMB/SFTP, atau S3) tidak ikut dihapus."

  !define MUI_FINISHPAGE_TITLE "Baseup telah dihapus"
  !define MUI_FINISHPAGE_TEXT "Terima kasih sudah memakai Baseup by Basement Works$\r$\n$\r$\nData Anda tetap aman di tujuan backup."
!endif
