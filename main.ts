import { App, Modal, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';

interface VaultLockerSettings {
	passwordHash: string;
	salt: string;
	lockdownUntil: number;
	devMode: boolean;
	autoLockMinutes: number;
	enableAutoLock: boolean;
}

const DEFAULT_SETTINGS: VaultLockerSettings = {
	passwordHash: '',
	salt: '',
	lockdownUntil: 0,
	devMode: false,
	autoLockMinutes: 5,
	enableAutoLock: false
};

export default class VaultLockerPlugin extends Plugin {
	settings: VaultLockerSettings;
	isLocked = true;
	private autoLockTimer: NodeJS.Timeout | null = null;

	async onload() {
		await this.loadSettings();

		if (this.settings.devMode) {
			console.log('VaultLocker: Dev mode enabled, skipping lock screen');
			this.isLocked = false;
			return;
		}

		if (!this.settings.passwordHash) {
			this.showFirstTimeSetup();
		} else {
			this.showLockScreen();
		}

		this.addCommand({
			id: 'lock-vault',
			name: 'Lock Vault',
			callback: () => {
				this.lockVault();
			}
		});

		this.addCommand({
			id: 'change-password',
			name: 'Change Password',
			callback: () => {
				new ChangePasswordModal(this.app, this).open();
			}
		});

		this.addSettingTab(new VaultLockerSettingTab(this.app, this));

		this.registerDomEvent(window, 'blur', () => {
			if (this.settings.enableAutoLock && !this.isLocked) {
				this.startAutoLockTimer();
			}
		});

		this.registerDomEvent(window, 'focus', () => {
			this.cancelAutoLockTimer();
		});
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	showFirstTimeSetup() {
		new FirstTimeSetupModal(this.app, this).open();
	}

	showLockScreen() {
		if (this.settings.lockdownUntil && Date.now() < this.settings.lockdownUntil) {
			const remainingMinutes = Math.ceil((this.settings.lockdownUntil - Date.now()) / 60000);
			new Notice(`请等待 ${remainingMinutes} 分钟后重试`, 10000);
			this.quitApp();
			return;
		}

		new LockScreenModal(this.app, this).open();
	}

	lockVault() {
		if (!this.settings.passwordHash) {
			new Notice('请先设置密码');
			return;
		}
		this.isLocked = true;
		this.showLockScreen();
	}

	unlockVault() {
		this.isLocked = false;
		this.settings.lockdownUntil = 0;
		this.saveSettings();
		new Notice('解锁成功！', 2000);
	}

	startAutoLockTimer() {
		this.cancelAutoLockTimer();
		this.autoLockTimer = setTimeout(() => {
			if (!this.isLocked) {
				this.lockVault();
			}
		}, this.settings.autoLockMinutes * 60000);
	}

	cancelAutoLockTimer() {
		if (this.autoLockTimer) {
			clearTimeout(this.autoLockTimer);
			this.autoLockTimer = null;
		}
	}

	quitApp() {
		setTimeout(() => {
			window.close();
		}, 1000);
	}

	async hashPassword(password: string, salt: Uint8Array): Promise<string> {
		const encoder = new TextEncoder();
		const keyMaterial = await crypto.subtle.importKey(
			'raw',
			encoder.encode(password),
			'PBKDF2',
			false,
			['deriveBits']
		);
		const hashBuffer = await crypto.subtle.deriveBits(
			{
				name: 'PBKDF2',
				salt: salt,
				iterations: 100000,
				hash: 'SHA-256'
			},
			keyMaterial,
			256
		);
		return Array.from(new Uint8Array(hashBuffer))
			.map(b => b.toString(16).padStart(2, '0'))
			.join('');
	}

	generateSalt(): Uint8Array {
		return crypto.getRandomValues(new Uint8Array(16));
	}

	hexToUint8Array(hex: string): Uint8Array {
		const bytes = new Uint8Array(hex.length / 2);
		for (let i = 0; i < hex.length; i += 2) {
			bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
		}
		return bytes;
	}

	uint8ArrayToHex(arr: Uint8Array): string {
		return Array.from(arr)
			.map(b => b.toString(16).padStart(2, '0'))
			.join('');
	}
}

class LockScreenModal extends Modal {
	plugin: VaultLockerPlugin;
	pinInput: string[] = [];
	failedAttempts = 0;
	maxAttempts = 5;
	dotsContainer: HTMLElement;
	errorMessage: HTMLElement;
	numberButtons: HTMLElement[] = [];
	private keydownHandler: (e: KeyboardEvent) => void;

	constructor(app: App, plugin: VaultLockerPlugin) {
		super(app);
		this.plugin = plugin;
		this.modalEl.addClass('vault-locker-modal');
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('vault-locker-content');

		const header = contentEl.createDiv('vault-locker-header');
		header.createEl('h2', { text: '🔒 黑曜石护卫师' });
		header.createEl('p', { text: '输入 6 位数字密码解锁' });

		this.dotsContainer = contentEl.createDiv('vault-locker-dots');
		for (let i = 0; i < 6; i++) {
			this.dotsContainer.createDiv('vault-locker-dot');
		}

		this.errorMessage = contentEl.createDiv('vault-locker-error');

		const keypad = contentEl.createDiv('vault-locker-keypad');

		for (let i = 1; i <= 9; i++) {
			const btn = this.createNumberButton(keypad, i.toString());
			this.numberButtons.push(btn);
		}

		const bottomRow = keypad.createDiv('vault-locker-keypad-row');
		this.createNumberButton(bottomRow, '0');
		this.createDeleteButton(bottomRow);

		this.keydownHandler = (e: KeyboardEvent) => {
			if (e.key >= '0' && e.key <= '9') {
				this.addDigit(e.key);
			} else if (e.key === 'Backspace') {
				this.removeDigit();
			} else if (e.key === 'Enter') {
				this.verifyPin();
			} else if (e.key === 'Escape') {
				e.preventDefault();
			}
		};
		document.addEventListener('keydown', this.keydownHandler);
	}

	createNumberButton(container: HTMLElement, number: string): HTMLElement {
		const btn = container.createDiv('vault-locker-button');
		btn.setText(number);
		btn.addEventListener('click', () => {
			this.addDigit(number);
			this.animateButton(btn);
		});
		return btn;
	}

	createDeleteButton(container: HTMLElement) {
		const btn = container.createDiv('vault-locker-button vault-locker-delete');
		btn.innerHTML = '⌫';
		btn.addEventListener('click', () => {
			this.removeDigit();
			this.animateButton(btn);
		});
	}

	animateButton(btn: HTMLElement) {
		btn.addClass('vault-locker-button-pressed');
		setTimeout(() => {
			btn.removeClass('vault-locker-button-pressed');
		}, 150);
	}

	addDigit(digit: string) {
		if (this.pinInput.length < 6) {
			this.pinInput.push(digit);
			this.updateDots();
			if (this.pinInput.length === 6) {
				setTimeout(() => this.verifyPin(), 200);
			}
		}
	}

	removeDigit() {
		if (this.pinInput.length > 0) {
			this.pinInput.pop();
			this.updateDots();
			this.clearError();
		}
	}

	updateDots() {
		const dots = this.dotsContainer.querySelectorAll('.vault-locker-dot');
		dots.forEach((dot, index) => {
			if (index < this.pinInput.length) {
				dot.addClass('vault-locker-dot-filled');
			} else {
				dot.removeClass('vault-locker-dot-filled');
			}
		});
	}

	async verifyPin() {
		if (this.pinInput.length !== 6) {
			return;
		}

		const inputPin = this.pinInput.join('');
		const salt = this.plugin.hexToUint8Array(this.plugin.settings.salt);
		const inputHash = await this.plugin.hashPassword(inputPin, salt);

		if (inputHash === this.plugin.settings.passwordHash) {
			this.onSuccess();
		} else {
			this.onFailure();
		}
	}

	onSuccess() {
		this.plugin.unlockVault();
		this.close();
	}

	onFailure() {
		this.failedAttempts++;
		this.pinInput = [];
		this.updateDots();

		if (this.failedAttempts >= this.maxAttempts) {
			this.showError(`密码错误次数过多，应用即将关闭`);
			this.plugin.settings.lockdownUntil = Date.now() + 10 * 60000;
			this.plugin.saveSettings();
			this.shakeAnimation();
			setTimeout(() => {
				this.plugin.quitApp();
			}, 2000);
		} else {
			const remaining = this.maxAttempts - this.failedAttempts;
			this.showError(`密码错误！还有 ${remaining} 次机会`);
			this.shakeAnimation();

			if (this.failedAttempts >= 3) {
				this.shuffleNumberButtons();
			}
		}
	}

	showError(message: string) {
		this.errorMessage.setText(message);
		this.errorMessage.addClass('vault-locker-error-visible');
	}

	clearError() {
		this.errorMessage.removeClass('vault-locker-error-visible');
	}

	shakeAnimation() {
		this.dotsContainer.addClass('vault-locker-shake');
		setTimeout(() => {
			this.dotsContainer.removeClass('vault-locker-shake');
		}, 500);
	}

	shuffleNumberButtons() {
		const keypad = this.contentEl.querySelector('.vault-locker-keypad');
		if (!keypad) return;

		const buttons = Array.from(keypad.querySelectorAll('.vault-locker-button'));
		for (let i = buttons.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			const temp = buttons[i].innerHTML;
			buttons[i].innerHTML = buttons[j].innerHTML;
			buttons[j].innerHTML = temp;
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class FirstTimeSetupModal extends Modal {
	plugin: VaultLockerPlugin;
	pinInput: string[] = [];
	confirmPinInput: string[] = [];
	isConfirmStep = false;
	dotsContainer: HTMLElement;
	headerText: HTMLElement;
	errorMessage: HTMLElement;
	private keydownHandler: (e: KeyboardEvent) => void;

	constructor(app: App, plugin: VaultLockerPlugin) {
		super(app);
		this.plugin = plugin;
		this.modalEl.addClass('vault-locker-modal');
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('vault-locker-content');

		const header = contentEl.createDiv('vault-locker-header');
		header.createEl('h2', { text: '🔐 首次设置' });
		this.headerText = header.createEl('p', { text: '请输入 6 位数字密码' });

		this.dotsContainer = contentEl.createDiv('vault-locker-dots');
		for (let i = 0; i < 6; i++) {
			this.dotsContainer.createDiv('vault-locker-dot');
		}

		this.errorMessage = contentEl.createDiv('vault-locker-error');

		const keypad = contentEl.createDiv('vault-locker-keypad');

		for (let i = 1; i <= 9; i++) {
			this.createNumberButton(keypad, i.toString());
		}

		const bottomRow = keypad.createDiv('vault-locker-keypad-row');
		this.createNumberButton(bottomRow, '0');
		this.createDeleteButton(bottomRow);

		this.keydownHandler = (e: KeyboardEvent) => {
			if (e.key >= '0' && e.key <= '9') {
				this.addDigit(e.key);
			} else if (e.key === 'Backspace') {
				this.removeDigit();
			} else if (e.key === 'Escape') {
				e.preventDefault();
			}
		};
		document.addEventListener('keydown', this.keydownHandler);
	}

	createNumberButton(container: HTMLElement, number: string) {
		const btn = container.createDiv('vault-locker-button');
		btn.setText(number);
		btn.addEventListener('click', () => {
			this.addDigit(number);
			this.animateButton(btn);
		});
	}

	createDeleteButton(container: HTMLElement) {
		const btn = container.createDiv('vault-locker-button vault-locker-delete');
		btn.innerHTML = '⌫';
		btn.addEventListener('click', () => {
			this.removeDigit();
			this.animateButton(btn);
		});
	}

	animateButton(btn: HTMLElement) {
		btn.addClass('vault-locker-button-pressed');
		setTimeout(() => {
			btn.removeClass('vault-locker-button-pressed');
		}, 150);
	}

	addDigit(digit: string) {
		const currentInput = this.isConfirmStep ? this.confirmPinInput : this.pinInput;
		if (currentInput.length < 6) {
			currentInput.push(digit);
			this.updateDots();
			if (currentInput.length === 6) {
				setTimeout(() => this.handleComplete(), 200);
			}
		}
	}

	removeDigit() {
		const currentInput = this.isConfirmStep ? this.confirmPinInput : this.pinInput;
		if (currentInput.length > 0) {
			currentInput.pop();
			this.updateDots();
			this.clearError();
		}
	}

	updateDots() {
		const currentInput = this.isConfirmStep ? this.confirmPinInput : this.pinInput;
		const dots = this.dotsContainer.querySelectorAll('.vault-locker-dot');
		dots.forEach((dot, index) => {
			if (index < currentInput.length) {
				dot.addClass('vault-locker-dot-filled');
			} else {
				dot.removeClass('vault-locker-dot-filled');
			}
		});
	}

	async handleComplete() {
		if (!this.isConfirmStep) {
			this.isConfirmStep = true;
			this.headerText.setText('请再次输入密码确认');
			this.updateDots();
		} else {
			const pin = this.pinInput.join('');
			const confirmPin = this.confirmPinInput.join('');

			if (pin === confirmPin) {
				await this.savePassword(pin);
			} else {
				this.showError('两次密码不一致，请重新设置');
				this.shakeAnimation();
				setTimeout(() => {
					this.reset();
				}, 1500);
			}
		}
	}

	async savePassword(pin: string) {
		const salt = this.plugin.generateSalt();
		const hash = await this.plugin.hashPassword(pin, salt);

		this.plugin.settings.passwordHash = hash;
		this.plugin.settings.salt = this.plugin.uint8ArrayToHex(salt);
		await this.plugin.saveSettings();

		this.plugin.isLocked = false;
		new Notice('密码设置成功！', 2000);
		this.close();
	}

	reset() {
		this.pinInput = [];
		this.confirmPinInput = [];
		this.isConfirmStep = false;
		this.headerText.setText('请输入 6 位数字密码');
		this.updateDots();
		this.clearError();
	}

	showError(message: string) {
		this.errorMessage.setText(message);
		this.errorMessage.addClass('vault-locker-error-visible');
	}

	clearError() {
		this.errorMessage.removeClass('vault-locker-error-visible');
	}

	shakeAnimation() {
		this.dotsContainer.addClass('vault-locker-shake');
		setTimeout(() => {
			this.dotsContainer.removeClass('vault-locker-shake');
		}, 500);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
		if (this.keydownHandler) {
			document.removeEventListener('keydown', this.keydownHandler);
		}
	}
}

class ChangePasswordModal extends Modal {
	plugin: VaultLockerPlugin;
	currentPinInput: string[] = [];
	newPinInput: string[] = [];
	confirmPinInput: string[] = [];
	step: 'current' | 'new' | 'confirm' = 'current';
	dotsContainer: HTMLElement;
	headerText: HTMLElement;
	errorMessage: HTMLElement;
	failedAttempts = 0;
	private keydownHandler: (e: KeyboardEvent) => void;

	constructor(app: App, plugin: VaultLockerPlugin) {
		super(app);
		this.plugin = plugin;
		this.modalEl.addClass('vault-locker-modal');
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('vault-locker-content');

		const header = contentEl.createDiv('vault-locker-header');
		header.createEl('h2', { text: '🔑 修改密码' });
		this.headerText = header.createEl('p', { text: '请输入当前密码' });

		this.dotsContainer = contentEl.createDiv('vault-locker-dots');
		for (let i = 0; i < 6; i++) {
			this.dotsContainer.createDiv('vault-locker-dot');
		}

		this.errorMessage = contentEl.createDiv('vault-locker-error');

		const keypad = contentEl.createDiv('vault-locker-keypad');

		for (let i = 1; i <= 9; i++) {
			this.createNumberButton(keypad, i.toString());
		}

		const bottomRow = keypad.createDiv('vault-locker-keypad-row');
		this.createNumberButton(bottomRow, '0');
		this.createDeleteButton(bottomRow);

		this.keydownHandler = (e: KeyboardEvent) => {
			if (e.key >= '0' && e.key <= '9') {
				this.addDigit(e.key);
			} else if (e.key === 'Backspace') {
				this.removeDigit();
			} else if (e.key === 'Escape') {
				e.preventDefault();
			}
		};
		document.addEventListener('keydown', this.keydownHandler);
	}

	createNumberButton(container: HTMLElement, number: string) {
		const btn = container.createDiv('vault-locker-button');
		btn.setText(number);
		btn.addEventListener('click', () => {
			this.addDigit(number);
			this.animateButton(btn);
		});
	}

	createDeleteButton(container: HTMLElement) {
		const btn = container.createDiv('vault-locker-button vault-locker-delete');
		btn.innerHTML = '⌫';
		btn.addEventListener('click', () => {
			this.removeDigit();
			this.animateButton(btn);
		});
	}

	animateButton(btn: HTMLElement) {
		btn.addClass('vault-locker-button-pressed');
		setTimeout(() => {
			btn.removeClass('vault-locker-button-pressed');
		}, 150);
	}

	addDigit(digit: string) {
		const currentInput = this.getCurrentInput();
		if (currentInput.length < 6) {
			currentInput.push(digit);
			this.updateDots();
			if (currentInput.length === 6) {
				setTimeout(() => this.handleComplete(), 200);
			}
		}
	}

	removeDigit() {
		const currentInput = this.getCurrentInput();
		if (currentInput.length > 0) {
			currentInput.pop();
			this.updateDots();
			this.clearError();
		}
	}

	getCurrentInput(): string[] {
		if (this.step === 'current') return this.currentPinInput;
		if (this.step === 'new') return this.newPinInput;
		return this.confirmPinInput;
	}

	updateDots() {
		const currentInput = this.getCurrentInput();
		const dots = this.dotsContainer.querySelectorAll('.vault-locker-dot');
		dots.forEach((dot, index) => {
			if (index < currentInput.length) {
				dot.addClass('vault-locker-dot-filled');
			} else {
				dot.removeClass('vault-locker-dot-filled');
			}
		});
	}

	async handleComplete() {
		if (this.step === 'current') {
			await this.verifyCurrentPassword();
		} else if (this.step === 'new') {
			this.step = 'confirm';
			this.headerText.setText('请再次输入新密码确认');
			this.updateDots();
		} else {
			await this.saveNewPassword();
		}
	}

	async verifyCurrentPassword() {
		const currentPin = this.currentPinInput.join('');
		const salt = this.plugin.hexToUint8Array(this.plugin.settings.salt);
		const inputHash = await this.plugin.hashPassword(currentPin, salt);

		if (inputHash === this.plugin.settings.passwordHash) {
			this.step = 'new';
			this.headerText.setText('请输入新密码');
			this.updateDots();
		} else {
			this.failedAttempts++;
			if (this.failedAttempts >= 3) {
				new Notice('当前密码错误次数过多', 3000);
				this.close();
			} else {
				this.showError('当前密码错误');
				this.shakeAnimation();
				this.currentPinInput = [];
				this.updateDots();
			}
		}
	}

	async saveNewPassword() {
		const newPin = this.newPinInput.join('');
		const confirmPin = this.confirmPinInput.join('');

		if (newPin === confirmPin) {
			const salt = this.plugin.generateSalt();
			const hash = await this.plugin.hashPassword(newPin, salt);

			this.plugin.settings.passwordHash = hash;
			this.plugin.settings.salt = this.plugin.uint8ArrayToHex(salt);
			await this.plugin.saveSettings();

			new Notice('密码修改成功！', 2000);
			this.close();
		} else {
			this.showError('两次密码不一致');
			this.shakeAnimation();
			setTimeout(() => {
				this.newPinInput = [];
				this.confirmPinInput = [];
				this.step = 'new';
				this.headerText.setText('请输入新密码');
				this.updateDots();
				this.clearError();
			}, 1500);
		}
	}

	showError(message: string) {
		this.errorMessage.setText(message);
		this.errorMessage.addClass('vault-locker-error-visible');
	}

	clearError() {
		this.errorMessage.removeClass('vault-locker-error-visible');
	}

	shakeAnimation() {
		this.dotsContainer.addClass('vault-locker-shake');
		setTimeout(() => {
			this.dotsContainer.removeClass('vault-locker-shake');
		}, 500);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
		if (this.keydownHandler) {
			document.removeEventListener('keydown', this.keydownHandler);
		}
	}
}

class VaultLockerSettingTab extends PluginSettingTab {
	plugin: VaultLockerPlugin;

	constructor(app: App, plugin: VaultLockerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'VaultLocker 设置' });

		new Setting(containerEl)
			.setName('修改密码')
			.setDesc('修改锁屏密码')
			.addButton(button => button
				.setButtonText('修改密码')
				.onClick(() => {
					new ChangePasswordModal(this.app, this.plugin).open();
				}));

		new Setting(containerEl)
			.setName('开发者模式')
			.setDesc('启用后将跳过锁屏（仅用于开发调试）')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.devMode)
				.onChange(async (value) => {
					this.plugin.settings.devMode = value;
					await this.plugin.saveSettings();
					new Notice('请重启 Obsidian 使设置生效');
				}));

		new Setting(containerEl)
			.setName('自动锁定')
			.setDesc('失去窗口焦点后自动锁定')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enableAutoLock)
				.onChange(async (value) => {
					this.plugin.settings.enableAutoLock = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('自动锁定时间')
			.setDesc('失去焦点后多少分钟自动锁定')
			.addSlider(slider => slider
				.setLimits(1, 30, 1)
				.setValue(this.plugin.settings.autoLockMinutes)
				.setDynamicTooltip()
				.onChange(async (value) => {
					this.plugin.settings.autoLockMinutes = value;
					await this.plugin.saveSettings();
				}));

		containerEl.createEl('h3', { text: '安全提示' });
		containerEl.createEl('p', { 
			text: '• 密码错误 5 次将自动关闭应用并锁定 10 分钟',
			cls: 'setting-item-description'
		});
		containerEl.createEl('p', { 
			text: '• 密码使用 PBKDF2-SHA256 加密存储，无法找回',
			cls: 'setting-item-description'
		});
		containerEl.createEl('p', { 
			text: '• 如忘记密码，需要删除插件数据文件夹重新设置',
			cls: 'setting-item-description'
		});
	}
}
