import { describe, expect, it } from 'vitest';
import { destinationAfterLogin, googleDisplayName, loginRedirect, safeReturnPath } from '@/lib/auth-flow';
describe('Возврат после Google-входа', () => {
  it('пустой профиль открывается для редактирования', () => { expect(destinationAfterLogin(null, '/stories')).toBe('/profile'); });
  it('заполненный профиль возвращается на исходную страницу', () => { expect(destinationAfterLogin({display_name:'Олег', family_name:'Суановы', country:'Россия', city:'Владикавказ'}, '/stories')).toBe('/stories'); });
  it('возврат не допускает внешнюю страницу', () => { expect(safeReturnPath('//example.org')).toBe('/'); expect(safeReturnPath('/\\example.org')).toBe('/'); });
  it('не возвращает на страницу входа', () => { expect(safeReturnPath('/auth?returnTo=/stories')).toBe('/'); });
  it('подставляет имя Google-аккаунта', () => { expect(googleDisplayName({full_name:' Олег Суанов '})).toBe('Олег Суанов'); });
});
describe('возврат после входа на ту страницу, откуда пришёл', () => {
  it('свои страницы: моя линия, страница фамилии, профиль', () => {
    expect(safeReturnPath('/my-line')).toBe('/my-line');
    expect(safeReturnPath('/surname/suanovy?tab=tree')).toBe('/surname/suanovy?tab=tree');
    expect(safeReturnPath('/profile')).toBe('/profile');
    expect(destinationAfterLogin({ display_name: 'Олег', family_name: 'Суановы', country: 'Россия', city: 'Владикавказ' }, '/my-line')).toBe('/my-line');
  });
  it('полная ссылка нашего сайта превращается в путь', () => {
    expect(safeReturnPath('https://www.ossetia.live/my-line')).toBe('/my-line');
    expect(safeReturnPath('https://ossetia.live/surname/suanovy?tab=tree#x')).toBe('/surname/suanovy?tab=tree#x');
    expect(safeReturnPath('https://ossetia.live')).toBe('/');
  });
  it('внешние адреса игнорируются', () => {
    for (const bad of [
      'https://evil.example/my-line',
      'https://ossetia.live.evil.example/my-line',
      'https://ossetia.live@evil.example/',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'http://ossetia.live/my-line',
      ' /my-line',
      42,
      undefined,
    ]) expect(safeReturnPath(bad)).toBe('/');
  });
  it('закрытая страница отправляет на вход с адресом возврата', () => {
    expect(loginRedirect('/my-line')).toEqual({ to: '/auth', search: { returnTo: '/my-line' } });
    expect(loginRedirect('/profile?tab=settings')).toEqual({ to: '/auth', search: { returnTo: '/profile?tab=settings' } });
    expect(loginRedirect('https://evil.example/')).toEqual({ to: '/auth', search: { returnTo: '/' } });
  });
});
