# Hardness & Cover: D&D 5e

[Русский](#русский) · [English](#english)

## Русский

Модуль для **Foundry VTT v14** и **D&D 5e от 6.0.6**. Проверенные версии в манифесте — Foundry 14.370 и D&D 5e 6.1.1. Интерфейс доступен на русском и английском.

### Возможности

- **Блок щитом.** Владелец надетого щита может заблокировать входящий урон. Твёрдость поглощает часть урона, остаток получают персонаж и щит. Твёрдость можно задать числом или формулой броска.
- **Прочность.** В листе щита видны ОЗ, предел поломки, состояние и бонус КБ. Настраиваются штраф к КБ, снятие и повторное надевание щита, а также ремонт из состояния «Уничтожен».
- **Укрытие и удар щитом.** За башенным щитом можно укрыться и получить бонусы к КБ и спасброскам Ловкости. Удар щитом создаёт в инвентаре оружие на основе щита и запускает атаку им. Рекомендую активировать Удар щитом, а потом настроить созданный предмет как хотите, после чего пользоваться атакой созданным оружием.
- **Шаблоны и кастомизация.** Вы можете сделать свои шаблоны щитов и быстро переключать существующие щиты на них, а настройки позволяют изменить почти каждый элемент мода под себя.


 · **Информация о щите в его описании.**

<img width="753" height="420" alt="image" src="https://github.com/user-attachments/assets/4bf0bfff-1be5-45b1-94b8-ceebc9c2771e" />


 · **Окно «Блок щитом», всплывающее после успешной атаки по вам.**

<img width="424" height="344" alt="image" src="https://github.com/user-attachments/assets/620c8241-657e-4065-9fdc-e488ee88d216" />


 · **Функции щита. Активируются через клик ПКМ по предмету "Щит" и нажатию "Действия со щитом"**

<img width="401" height="214" alt="image" src="https://github.com/user-attachments/assets/6876015f-0bac-44f6-8f8a-a2cd689f6371" />


 · **Карточка результата в чате после блокирования урона. Имеет несколько тем в настройках модуля.**

<img width="298" height="377" alt="image" src="https://github.com/user-attachments/assets/cb3a7ac5-54e1-48b5-a6d9-d2d0b96fa692" />


### Настройки

Ведущий выбирает ресурс затрачиваемый блоком щитом, получателей запроса и таймер, может скрыть урон и ограничить его источники в блэеклисте. Есть настраиваемые шаблоны щитов, правила ремонта, разные темы карточек чата и отдельные звуки повреждения, поломки и уничтожения. Шаблон **«Как задумано»** заполняет настройки мира готовыми к игре значениями.

Модуль работает со стандартным применением урона D&D 5e. В компендиуме, для удобства Ведущих есть макросы запрета блока для выделенных токенов и всего мира.

 · **Раздел «Блок щитом» в настройках модуля**
<img width="914" height="984" alt="image" src="https://github.com/user-attachments/assets/4de20ae6-e180-481c-8f5f-12cdbf089577" />

### Совместимость

Версии, учтённые при интеграции для Foundry VTT 14.370 и D&D 5e 6.1.1.

| Модуль | Версия | Что учитывает Hardness & Cover |
| --- | --- | --- |
| Midi-QOL | `14.7.0` | Блок перед применением урона и общий учёт расходуемого ресурса |
| Dynamic Active Effects (DAE) | `14.6.10` | Активные эффекты укрытия и ключ запрета Блока щитом |
| Tidy 5e Sheets | `15.0.1` | Панель состояния щита в описании предмета |
| Coven’s Automation Toolkit (CAT) | `0.1.10` | Предложение блока после модификаторов урона |
| Cauldron of Plentiful Resources (chris-premades) | `2.1.10` | Ограничения реакции, используемые автоматизациями |
| Gambit’s Premades | `3.0.8` | Ограничения реакции и дополнительный урон «Ярости маленького» |
| Face and Back | `1.0.0` | Итоговое направление удара с учётом защитного разворота (ещё не вышел) |

### Рекомендуемые модули

[Руки на токене](https://github.com/che6ip/Token-hands/)

[D&D 5e: Руки на токене](https://github.com/che6ip/Token-hands-DnD5e)

### Установка

1. В Foundry откройте **Дополнительные модули → Установить модуль**, вставьте адрес манифеста и нажмите «Установить». [Манифест модуля](https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/module.json)
2. В мире D&D 5e включите **Hardness & Cover: D&D 5e** в списке модулей, наденьте щит и откройте его описание.

Для ручной установки распакуйте папку `hc-dnd5e` из релизного ZIP в `Data/modules/` и перезапустите Foundry. При переходе со сборки разработки с номером выше 1.0.0 используйте ручную установку и сохраните имя папки `hc-dnd5e`. [Релизы](https://github.com/y-deda-povis/HC-DND5e/releases)

Автор — **y_deda_povis**. [GNU GENERAL PUBLIC LICENSE Version 3](LICENSE) · [История изменений](CHANGELOG.md)

## English

A module for **Foundry VTT v14** and **D&D 5e 6.0.6 or later**. The manifest lists Foundry 14.370 and D&D 5e 6.1.1 as verified versions. The interface is available in Russian and English.

### Features

- **Shield Block.** The bearer of an equipped shield can block incoming damage. Hardness absorbs part of it, and the bearer and shield both take the remainder. Hardness can be a fixed value or a roll formula.
- **Durability.** The shield sheet shows HP, Broken Threshold, condition, and AC bonus. Configure AC penalties, automatic unequipping and re-equipping, and whether a destroyed shield can be repaired.
- **Take Cover and Shield Bash.** Take Cover behind a tower shield to gain AC and Dexterity saving throw bonuses. Shield Bash uses an improvised weapon attack with configurable damage.

· Shield Block prompt and result card (screenshot above)

### Configuration

The GM can choose the resource spent on a block, who receives the prompt, and the decision timer. Incoming damage can be hidden and eligible sources restricted. The module includes a blacklist, custom shield templates, repair rules, chat card styles, and separate sounds for damage, breaking, and destruction. The **As Intended** preset fills in world settings with values you can customize.

The module works with standard D&D 5e damage application. The compendium includes macros to disable blocking for selected tokens or the entire world.

· Shield Block section of the module settings (screenshot above)

### Compatibility

Versions used as integration targets for Foundry VTT 14.370 and D&D 5e 6.1.1.

| Module | Version | What Hardness & Cover accounts for |
| --- | --- | --- |
| Midi-QOL | `14.7.0` | Shield Block before damage application and shared resource tracking |
| Dynamic Active Effects (DAE) | `14.6.10` | Take Cover active effects and the key for disabling Shield Block |
| Tidy 5e Sheets | `15.0.1` | Shield status panel in the item description |
| Coven’s Automation Toolkit (CAT) | `0.1.10` | Shield Block prompt after damage modifiers |
| Cauldron of Plentiful Resources (chris-premades) | `2.1.10` | Reaction restrictions used by automations |
| Gambit’s Premades | `3.0.8` | Reaction restrictions and Fury of the Small bonus damage |
| Face and Back | `1.1.2` | Final attack direction after defensive turning |

### Installation

1. In Foundry, open **Add-on Modules → Install Module**, paste the manifest URL, and click **Install**. [Module manifest](https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/module.json)
2. In a D&D 5e world, enable **Hardness & Cover: D&D 5e**, equip a shield, and open its description.

To install manually, extract the `hc-dnd5e` folder from the release ZIP into `Data/modules/` and restart Foundry. When moving from a development build numbered above 1.0.0, install manually and keep the `hc-dnd5e` folder name. [Releases](https://github.com/y-deda-povis/HC-DND5e/releases)

Author — **y_deda_povis**. [GNU GENERAL PUBLIC LICENSE Version 3](LICENSE) · [Changelog](CHANGELOG.md)
