import { describe, expect, it } from 'vitest';
import { initialProfileMode, profileInitials } from '@/lib/profile-view';

describe('Режим профиля', () => {
  it('открывает первый вход без профиля в редактировании', () => {
    expect(initialProfileMode(null)).toBe('edit');
  });
  it('открывает пустой профиль в редактировании', () => {
    expect(initialProfileMode({ display_name: ' ', family_name: '', country: '', city: null })).toBe('edit');
  });
  it('открывает заполненный профиль в просмотре', () => {
    expect(initialProfileMode({ display_name: 'Алан', family_name: 'Суановы', country: 'Россия', city: 'Владикавказ' })).toBe('view');
  });
  it('держит профиль в редактировании, пока нет фамилии, страны и города', () => {
    expect(initialProfileMode({ family_name: 'Суановы' })).toBe('edit');
    expect(initialProfileMode({ display_name: 'Алан', family_name: 'Суановы', country: 'Россия' })).toBe('edit');
  });
  it('использует инициалы имени и фамилии без фото', () => {
    expect(profileInitials(' Алан ', ' Суановы ')).toBe('АС');
  });
});