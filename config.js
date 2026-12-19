/**
 * 희노애락 운영앱 설정 파일
 *
 * 배포 시 API_URL에 Google Apps Script 웹 앱 배포 주소(https://script.google.com/macros/s/.../exec)를 넣는다.
 * API_URL이 비어 있으면 로컬 미리보기(데모) 모드로 동작하며, 변경 사항은 브라우저 localStorage에만 저장된다.
 *
 * 주의: 이 파일에는 입장키나 임원 암호를 절대 적지 않는다.
 */
window.HINO_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbw5tycoI7Q_UuiyTsnHvonkL8rNXQF_TVLB_5xjgjKQZnXXXMVclU6FqsEu1auIp6ii/exec',
  APP_TITLE: '희노애락',
  APP_SUBTITLE: '喜怒哀樂',
  CURRENT_YEAR: 2026
};
