#!/bin/sh
# core.js + apps-script/_server.js → apps-script/Code.gs (구글 Apps Script에 붙여넣을 파일)
cd "$(dirname "$0")"
{
  echo "/* ====================================================================="
  echo " * 우리반 한 해 마무리 — Google Apps Script (Code.gs)"
  echo " * 이 파일 전체를 Apps Script 편집기의 Code.gs에 붙여넣으세요."
  echo " * (core.js와 apps-script/_server.js를 합쳐서 만든 파일이에요)"
  echo " * ===================================================================== */"
  echo
  cat core.js
  cat apps-script/_server.js
} > apps-script/Code.gs
echo "apps-script/Code.gs 생성 완료"
