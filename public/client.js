const socket = io();
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// UI Elements
const lobbyScreen = document.getElementById('lobby-screen');
const gameUI = document.getElementById('game-ui');
const createBtn = document.getElementById('create-btn');
const joinBtn = document.getElementById('join-btn');
const roomCodeInput = document.getElementById('room-code-input');
const roomInfo = document.getElementById('room-info');
const displayRoomCode = document.getElementById('display-room-code');
const playerList = document.getElementById('player-list');
const startBtn = document.getElementById('start-btn');
const waitingMsg = document.getElementById('waiting-msg');
const errorMsg = document.getElementById('error-msg');
const hpDisplay = document.getElementById('hp-display');
const xpBar = document.getElementById('xp-bar');
const levelDisplay = document.getElementById('level-display');
const reviveOverlay = document.getElementById('revive-overlay');
const reviveProgress = document.getElementById('revive-progress');
const levelupScreen = document.getElementById('levelup-screen');
const upgradeContainer = document.getElementById('upgrade-container');
const dashChargesDisplay = document.getElementById('dash-charges');
const gameOverScreen = document.getElementById('game-over-screen');
const restartBtn = document.getElementById('restart-btn');
const quitBtn = document.getElementById('quit-btn');
const waitingRestartMsg = document.getElementById('waiting-restart-msg');
const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseQuitBtn = document.getElementById('pause-quit-btn');
const leaderboardList = document.getElementById('leaderboard-list');
const leaderboardModal = document.getElementById('leaderboard-modal');
const showLeaderboardBtn = document.getElementById('show-leaderboard-btn');
const closeLeaderboardBtn = document.getElementById('close-leaderboard');
const timeDisplay = document.getElementById('time-display');
const killsDisplay = document.getElementById('kills-display');
const scoreSubmitSection = document.getElementById('score-submit-section');
const teamNameInput = document.getElementById('team-name-input');
const submitScoreBtn = document.getElementById('submit-score-btn');

// Game State
let myPlayerId = null;
let myRoomCode = null;
let isHost = false;
let isGameRunning = false;
let players = []; 
let gameState = {
    players: {}, 
    enemies: [], 
    loot: [], 
    projectiles: [], 
    damageTexts: [], // {x, y, text, color, life}
    xp: 0,
    level: 1,
    nextLevelXp: 100,
    paused: false,
    isManualPause: false, 
    gameOver: false,
    timeElapsed: 0,
    killCount: 0
};

// Input State
const keys = {
    w: false, a: false, s: false, d: false,
    ArrowUp: false, ArrowLeft: false, ArrowDown: false, ArrowRight: false,
    " ": false
};

let spacePressed = false; 

// Resize Canvas
function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// --- Socket Events ---

socket.on('connect', () => {
    console.log('Connected to server');
});

socket.on('leaderboardUpdate', (data) => {
    renderLeaderboard(data);
});

socket.on('roomCreated', (data) => {
    myRoomCode = data.roomCode;
    myPlayerId = data.playerId;
    isHost = true;
    setupLobbyUI(data.roomCode);
    startBtn.classList.remove('hidden');
    waitingMsg.classList.add('hidden');
});

socket.on('roomJoined', (data) => {
    myRoomCode = data.roomCode;
    myPlayerId = data.playerId;
    isHost = false;
    setupLobbyUI(data.roomCode);
    startBtn.classList.add('hidden');
    waitingMsg.classList.remove('hidden');
});

socket.on('playerListUpdate', (serverPlayers) => {
    players = serverPlayers;
    renderPlayerList();
});

socket.on('gameStarted', () => {
    lobbyScreen.classList.add('hidden');
    gameUI.classList.remove('hidden');
    gameOverScreen.classList.add('hidden');
    pauseMenu.classList.add('hidden');
    isGameRunning = true;
    
    if (isHost) {
        initHostGame();
    } else {
        requestAnimationFrame(gameLoop);
    }
});

socket.on('gameRestarted', () => {
    gameOverScreen.classList.add('hidden');
});

socket.on('error', (msg) => {
    errorMsg.innerText = msg;
});

socket.on('gameStateUpdate', (state) => {
    if (!isHost) {
        gameState = state;
        updateHUD();
        
        // Handle Screens
        if (gameState.isManualPause) {
            pauseMenu.classList.remove('hidden');
        } else {
            pauseMenu.classList.add('hidden');
        }

        if (!gameState.paused || gameState.isManualPause) {
            levelupScreen.classList.add('hidden');
        }

        if (gameState.gameOver) {
            showGameOver();
        } else {
            gameOverScreen.classList.add('hidden');
        }
    }
});

socket.on('levelUp', ({ options }) => {
    showLevelUpScreen(options);
});

socket.on('upgradeApplied', () => {
    levelupScreen.classList.add('hidden');
});

socket.on('remotePlayerInput', ({ playerId, input }) => {
    if (isHost && isGameRunning) {
        handleRemoteInput(playerId, input);
    }
});

socket.on('remoteSelectUpgrade', ({ upgradeId }) => {
    if (isHost && gameState.paused && !gameState.isManualPause) {
        applyUpgrade(upgradeId);
    }
});

socket.on('remoteTogglePause', () => {
    if (isHost) togglePause();
});

// --- UI Logic ---

createBtn.addEventListener('click', () => {
    socket.emit('createRoom');
});

joinBtn.addEventListener('click', () => {
    const code = roomCodeInput.value;
    if (code.length === 4) {
        socket.emit('joinRoom', code);
    } else {
        errorMsg.innerText = "Enter a 4-letter code";
    }
});

startBtn.addEventListener('click', () => {
    socket.emit('startGame', myRoomCode);
});

restartBtn.addEventListener('click', () => {
    if (isHost) {
        initHostGame(); 
        socket.emit('gameState', { roomCode: myRoomCode, state: gameState }); 
    }
});

if (submitScoreBtn) {
    submitScoreBtn.addEventListener('click', () => {
        const name = teamNameInput.value.trim() || "Anonymous Gabagoolers";
        socket.emit('submitScore', {
            teamName: name,
            timeSeconds: gameState.timeElapsed,
            kills: gameState.killCount
        });
        scoreSubmitSection.classList.add('hidden');
        alert("Score Submitted!");
    });
}

quitBtn.addEventListener('click', () => { window.location.reload(); });
if (pauseQuitBtn) pauseQuitBtn.addEventListener('click', () => { window.location.reload(); });
if (resumeBtn) resumeBtn.addEventListener('click', () => { 
    if (isHost) togglePause(); 
    else socket.emit('playerInput', { roomCode: myRoomCode, input: { type: 'togglePause' } });
});

// Leaderboard Modal Logic
if (showLeaderboardBtn) {
    showLeaderboardBtn.addEventListener('click', () => {
        socket.emit('getLeaderboard'); // Fetch latest
        leaderboardModal.classList.remove('hidden');
    });
}

if (closeLeaderboardBtn) {
    closeLeaderboardBtn.addEventListener('click', () => {
        leaderboardModal.classList.add('hidden');
    });
}

// Close modal if clicking outside content
window.addEventListener('click', (e) => {
    if (e.target === leaderboardModal) {
        leaderboardModal.classList.add('hidden');
    }
});

function setupLobbyUI(code) {
    document.querySelector('.lobby-controls').classList.add('hidden');
    roomInfo.classList.remove('hidden');
    displayRoomCode.innerText = code;
}

function renderPlayerList() {
    playerList.innerHTML = '';
    players.forEach(p => {
        const div = document.createElement('div');
        div.className = 'player-item';
        div.style.color = p.color;
        div.innerText = `${p.name} (${p.role}) ${p.id === myPlayerId ? '(You)' : ''}`;
        playerList.appendChild(div);
    });
}

function renderLeaderboard(data) {
    if (!leaderboardList) return;
    leaderboardList.innerHTML = ''; // Clear current
    if (data.length === 0) {
        leaderboardList.innerHTML = '<p>No scores yet! Be the first!</p>';
        return;
    }
    const table = document.createElement('table');
    table.className = 'leaderboard-table';
    table.innerHTML = `<tr><th>Team</th><th>Time</th><th>Kills</th></tr>`;
    data.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${row.teamName}</td><td>${Math.floor(row.timeSeconds)}s</td><td>${row.kills}</td>`;
        table.appendChild(tr);
    });
    leaderboardList.appendChild(table);
}

function updateHUD() {
    const pct = Math.min(100, (gameState.xp / gameState.nextLevelXp) * 100);
    xpBar.style.width = `${pct}%`;
    levelDisplay.innerText = `Lvl ${gameState.level}`;
    
    if (timeDisplay) timeDisplay.innerText = Math.floor(gameState.timeElapsed) + "s";
    if (killsDisplay) killsDisplay.innerText = gameState.killCount;

    const p = gameState.players[myPlayerId];
    if (p) {
        hpDisplay.innerText = Math.max(0, Math.floor(p.hp));
        dashChargesDisplay.innerText = Math.floor(p.dashCharges);
    }
}

function showLevelUpScreen(options) {
    if (gameState.isManualPause) return; 
    levelupScreen.classList.remove('hidden');
    upgradeContainer.innerHTML = '';
    
    options.forEach(opt => {
        const card = document.createElement('div');
        card.className = 'upgrade-card';
        card.innerHTML = `
            <div class="upgrade-icon">${opt.icon}</div>
            <h3>${opt.name}</h3>
            <p>${opt.desc}</p>
        `;
        card.onclick = () => {
            if (isHost) {
                applyUpgrade(opt.id);
            } else {
                socket.emit('playerInput', { 
                    roomCode: myRoomCode, 
                    input: { type: 'selectUpgrade', upgradeId: opt.id } 
                });
            }
        };
        upgradeContainer.appendChild(card);
    });
}

function showGameOver() {
    gameOverScreen.classList.remove('hidden');
    
    // Show score
    const scoreText = `Time: ${Math.floor(gameState.timeElapsed)}s | Kills: ${gameState.killCount}`;
    // We can inject this text somewhere or just rely on HUD being visible behind? 
    // Better to add a summary element.
    
    if (isHost) {
        restartBtn.classList.remove('hidden');
        waitingRestartMsg.classList.add('hidden');
        if (scoreSubmitSection) scoreSubmitSection.classList.remove('hidden'); // Allow host to submit for team
    } else {
        restartBtn.classList.add('hidden');
        waitingRestartMsg.classList.remove('hidden');
        if (scoreSubmitSection) scoreSubmitSection.classList.add('hidden');
    }
}

// --- Input Handling ---

window.addEventListener('keydown', (e) => {
    if (keys.hasOwnProperty(e.key)) keys[e.key] = true;
    if (e.key === " " && !spacePressed) {
        keys[" "] = true;
        spacePressed = true;
    }
    if (e.key === "Escape") {
        if (isGameRunning && !gameState.gameOver) {
            if (isHost) {
                togglePause();
            } else {
                socket.emit('playerInput', { roomCode: myRoomCode, input: { type: 'togglePause' } });
            }
        }
    }
});

window.addEventListener('keyup', (e) => {
    if (keys.hasOwnProperty(e.key)) keys[e.key] = false;
    if (e.key === " ") {
        keys[" "] = false; 
        spacePressed = false;
    }
});

function getPlayerInput() {
    let dx = 0;
    let dy = 0;
    if (keys.w || keys.ArrowUp) dy -= 1;
    if (keys.s || keys.ArrowDown) dy += 1;
    if (keys.a || keys.ArrowLeft) dx -= 1;
    if (keys.d || keys.ArrowRight) dx += 1;
    
    if (dx !== 0 || dy !== 0) {
        const len = Math.sqrt(dx*dx + dy*dy);
        dx /= len;
        dy /= len;
    }
    
    const input = { dx, dy, dash: keys[" "] };
    if (keys[" "]) keys[" "] = false; 
    return input;
}

// --- Host Logic (Physics & State) ---

let availableUpgrades = [];
let loopRunning = false;
const hostInputMap = {}; 

function startGameLoop() {
    if (!loopRunning) {
        loopRunning = true;
        requestAnimationFrame(hostGameLoop);
    }
}

function initHostGame() {
    gameState.players = {};
    gameState.enemies = [];
    gameState.loot = [];
    gameState.projectiles = [];
    gameState.damageTexts = [];
    gameState.xp = 0;
    gameState.level = 1;
    gameState.nextLevelXp = 100;
    gameState.paused = false;
    gameState.isManualPause = false;
    gameState.gameOver = false;
    gameState.timeElapsed = 0;
    gameState.killCount = 0;

    gameOverScreen.classList.add('hidden'); 
    pauseMenu.classList.add('hidden');
    if (scoreSubmitSection) scoreSubmitSection.classList.add('hidden');
    resize();

    players.forEach(p => {
        gameState.players[p.id] = {
            id: p.id,
            x: canvas.width / 2 + (Math.random() * 100 - 50),
            y: canvas.height / 2 + (Math.random() * 100 - 50),
            hp: 100,
            maxHp: 100,
            color: p.color,
            role: p.role || 'Unknown',
            isGhost: false,
            reviveTimer: 0,
            speed: 5,
            lastDir: { dx: 1, dy: 0 },
            attackCooldown: 0,
            dashCharges: 2,
            maxDashes: 2,
            dashCooldown: 0, 
            isDashing: false,
            dashTimer: 0, 
            dashVec: { dx: 0, dy: 0 },
            stats: {
                damageMult: 1,
                speedMult: 1,
                sizeMult: 1, 
                projectileCount: 1,
                attackRate: 1,
                weapons: {
                    garlic: { active: false, dmg: 15.0, size: 1.5 }, 
                    pizzaCutter: { active: false, dmg: 20.0, size: 1.3, count: 1, angle: 0 }, 
                    cannoli: { active: false, dmg: 40.0, size: 1.0, count: 1, cooldown: 0 }
                }
            }
        };
        hostInputMap[p.id] = { dx: 0, dy: 0, dash: false };
    });
    
    lastTime = Date.now();
    startGameLoop();
}

function togglePause() {
    gameState.isManualPause = !gameState.isManualPause;
    gameState.paused = gameState.isManualPause || (gameState.xp >= gameState.nextLevelXp);
    
    if (gameState.isManualPause) {
        pauseMenu.classList.remove('hidden');
        levelupScreen.classList.add('hidden');
    } else {
        pauseMenu.classList.add('hidden');
        if (gameState.xp >= gameState.nextLevelXp) {
            showLevelUpScreen(availableUpgrades);
        }
    }
    socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
}

function handleRemoteInput(playerId, input) {
    if (input.type === 'selectUpgrade') {
        if (gameState.paused && !gameState.isManualPause) {
            applyUpgrade(input.upgradeId);
        }
    } else if (input.type === 'togglePause') {
        togglePause();
    } else {
        hostInputMap[playerId] = input;
    }
}

function generateUpgrades() {
    const refP = gameState.players[Object.keys(gameState.players)[0]];
    const weapons = refP ? refP.stats.weapons : { garlic: {}, pizzaCutter: {}, cannoli: {} };

    const pool = [
        { id: 'meatball_spicy', name: 'Spicy Meatball', icon: '🌶️', desc: 'Team Damage +20%' },
        { id: 'delivery_fast', name: 'Fast Delivery', icon: '🛵', desc: 'Team Speed +10%' },
        { id: 'extra_cheese', name: 'Extra Cheese', icon: '🧀', desc: 'Heal 50% + Max HP' },
        { id: 'family_meal', name: 'Family Meal', icon: '🍝', desc: '+1 Projectile for everyone' },
        { id: 'kitchen_hands', name: 'Kitchen Hands', icon: '👐', desc: 'Atk Speed +15%' },
        { id: 'big_portions', name: 'Big Portions', icon: '🍲', desc: 'Weapon Size +20%' }, 
        { id: 'espresso', name: 'Espresso Shot', icon: '☕', desc: 'Speed & Atk Speed +10%' }
    ];

    if (!weapons.garlic.active) {
        pool.push({ id: 'unlock_garlic', name: 'Garlic Aura', icon: '🥖', desc: 'Unlock: Dmgs nearby enemies' });
    } else {
        pool.push(createRandomWeaponUpgrade('garlic', 'Garlic', '🥖'));
    }

    if (!weapons.pizzaCutter.active) {
        pool.push({ id: 'unlock_pizza', name: 'Pizza Cutter', icon: '🍕', desc: 'Unlock: Orbiting Blade' });
    } else {
        pool.push(createRandomWeaponUpgrade('pizzaCutter', 'Pizza Cutter', '🍕'));
    }

    if (!weapons.cannoli.active) {
        pool.push({ id: 'unlock_cannoli', name: 'Cannoli Bazooka', icon: '🍩', desc: 'Unlock: Explosive Pastry' });
    } else {
        pool.push(createRandomWeaponUpgrade('cannoli', 'Cannoli', '🍩'));
    }
    
    const shuffled = pool.sort(() => 0.5 - Math.random());
    return shuffled.slice(0, 3);
}

function createRandomWeaponUpgrade(weaponKey, weaponName, icon) {
    const types = ['Damage', 'Size', 'Count']; 
    const type = types[Math.floor(Math.random() * types.length)];
    
    let id = `upgrade_${weaponKey}_${type.toLowerCase()}`;
    let desc = '';
    
    if (type === 'Damage') desc = `${weaponName} Dmg +25%`;
    if (type === 'Size') desc = `${weaponName} Size +20%`;
    if (type === 'Count') desc = `${weaponName} Count +1`;

    return { id, name: `${weaponName} Up!`, icon, desc };
}

function applyUpgrade(upgradeId) {
    for (let pid in gameState.players) {
        const stats = gameState.players[pid].stats;
        
        if (upgradeId === 'meatball_spicy') stats.damageMult += 0.2;
        if (upgradeId === 'delivery_fast') stats.speedMult += 0.1;
        if (upgradeId === 'extra_cheese') {
             const p = gameState.players[pid];
             p.maxHp += 20;
             p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.5);
        }
        if (upgradeId === 'family_meal') stats.projectileCount += 1;
        if (upgradeId === 'kitchen_hands') stats.attackRate += 0.15;
        if (upgradeId === 'big_portions') stats.sizeMult += 0.2;
        if (upgradeId === 'espresso') { stats.speedMult += 0.1; stats.attackRate += 0.1; }

        if (upgradeId === 'unlock_garlic') stats.weapons.garlic.active = true;
        if (upgradeId === 'unlock_pizza') stats.weapons.pizzaCutter.active = true;
        if (upgradeId === 'unlock_cannoli') stats.weapons.cannoli.active = true;

        if (upgradeId.startsWith('upgrade_')) {
            const parts = upgradeId.split('_'); 
            let weaponKey = parts[1];
            const type = parts[2];
            
            const w = stats.weapons[weaponKey];
            if (w) {
                if (type === 'damage') w.dmg *= 1.25;
                if (type === 'size') w.size *= 1.2;
                if (type === 'count') w.count += 1;
            }
        }
    }

    gameState.paused = false;
    socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
    levelupScreen.classList.add('hidden');
}

function spawnDamageText(x, y, damage) {
    gameState.damageTexts.push({
        x: x + (Math.random()*20-10), 
        y: y + (Math.random()*20-10),
        text: Math.floor(damage),
        color: '#fff',
        life: 1.0
    });
}

let lastTime = Date.now();
let enemySpawnTimer = 0;

function hostGameLoop() {
    if (!isGameRunning) return;

    if (gameState.gameOver || gameState.paused) {
        if (gameState.gameOver) socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
        requestAnimationFrame(hostGameLoop);
        return;
    }

    const now = Date.now();
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    
    gameState.timeElapsed += dt; // Track time

    let aliveCount = 0;
    for (const pid in gameState.players) {
        if (!gameState.players[pid].isGhost) aliveCount++;
    }
    
    if (aliveCount === 0 && Object.keys(gameState.players).length > 0) {
        gameState.gameOver = true;
        socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
        showGameOver();
        requestAnimationFrame(hostGameLoop);
        return;
    }

    if (gameState.xp >= gameState.nextLevelXp) {
        gameState.level++;
        gameState.xp -= gameState.nextLevelXp;
        gameState.nextLevelXp = Math.floor(gameState.nextLevelXp * 1.2);
        gameState.paused = true;
        availableUpgrades = generateUpgrades();
        socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
        socket.emit('playerInput', { roomCode: myRoomCode, input: { type: 'hostLevelUp', options: availableUpgrades } });
        showLevelUpScreen(availableUpgrades);
        requestAnimationFrame(hostGameLoop);
        return;
    }

    hostInputMap[myPlayerId] = getPlayerInput();

    for (const pid in gameState.players) {
        const p = gameState.players[pid];
        const input = hostInputMap[pid] || { dx: 0, dy: 0, dash: false };

        if (!p.isGhost) {
            if (p.dashCharges < p.maxDashes) {
                p.dashCooldown -= dt;
                if (p.dashCooldown <= 0) {
                    p.dashCharges++;
                    p.dashCooldown = 5; 
                }
            }

            if (input.dash && p.dashCharges >= 1 && !p.isDashing) {
                p.isDashing = true;
                p.dashTimer = 0.2; 
                p.dashCharges--;
                if (input.dx !== 0 || input.dy !== 0) p.dashVec = { dx: input.dx, dy: input.dy };
                else p.dashVec = { dx: p.lastDir.dx, dy: p.lastDir.dy };
            }

            if (p.isDashing) {
                p.dashTimer -= dt;
                p.x += p.dashVec.dx * p.speed * 3; 
                p.y += p.dashVec.dy * p.speed * 3;
                if (p.dashTimer <= 0) p.isDashing = false;
            } else {
                const speed = p.speed * (p.stats ? p.stats.speedMult : 1);
                p.x += input.dx * speed;
                p.y += input.dy * speed;
                if (input.dx !== 0 || input.dy !== 0) p.lastDir = { dx: input.dx, dy: input.dy };
            }

            p.x = Math.max(0, Math.min(canvas.width, p.x));
            p.y = Math.max(0, Math.min(canvas.height, p.y));
            
            const globalSize = p.stats.sizeMult || 1;

            // 1. Standard Auto-Fire
            p.attackCooldown -= dt;
            const fireDelay = 1.0 / (p.stats ? p.stats.attackRate : 1);
            
            if (p.attackCooldown <= 0) {
                p.attackCooldown = fireDelay;
                let target = null;
                let minE = Infinity;
                gameState.enemies.forEach(e => {
                    const d = Math.hypot(e.x - p.x, e.y - p.y);
                    if (d < minE) { minE = d; target = e; }
                });

                let shotDx = p.lastDir.dx;
                let shotDy = p.lastDir.dy;

                if (target && minE < 400) {
                    const dX = target.x - p.x;
                    const dY = target.y - p.y;
                    const len = Math.sqrt(dX*dX + dY*dY);
                    shotDx = dX / len;
                    shotDy = dY / len;
                }

                const count = p.stats ? p.stats.projectileCount : 1;
                const spread = 0.2; 
                
                for(let i=0; i<count; i++) {
                    let angleOffset = 0;
                    if (count > 1) angleOffset = (i - (count-1)/2) * spread;
                    const cos = Math.cos(angleOffset);
                    const sin = Math.sin(angleOffset);
                    const newDx = shotDx * cos - shotDy * sin;
                    const newDy = shotDx * sin + shotDy * cos;

                    gameState.projectiles.push({
                        id: Math.random(),
                        x: p.x, y: p.y,
                        dx: newDx, dy: newDy,
                        speed: 10,
                        ownerId: pid,
                        life: 1.5,
                        type: 'meatball',
                        damage: 10 * (p.stats ? p.stats.damageMult : 1),
                        scale: globalSize
                    });
                }
            }

            // 2. Garlic Aura
            const garlic = p.stats.weapons.garlic;
            if (garlic.active) {
                p.stats.garlicCooldown = (p.stats.garlicCooldown || 0) - dt;
                if (p.stats.garlicCooldown <= 0) {
                    p.stats.garlicCooldown = 0.2; 
                    const dmg = garlic.dmg * p.stats.damageMult; 
                    const radius = 80 * garlic.size * globalSize;
                    gameState.enemies.forEach(e => {
                        if (Math.hypot(p.x - e.x, p.y - e.y) < radius) { 
                             e.hp -= dmg;
                             spawnDamageText(e.x, e.y, dmg);
                        }
                    });
                }
            }

            // 3. Pizza Cutter
            const pizza = p.stats.weapons.pizzaCutter;
            if (pizza.active) {
                pizza.angle = (pizza.angle || 0) + dt * 3; 
                const radius = 70 * pizza.size * globalSize;
                const bladeCount = p.stats.projectileCount + (pizza.count - 1); 
                const dmg = pizza.dmg * p.stats.damageMult;

                for(let i=0; i<bladeCount; i++) {
                    const angleOffset = (Math.PI * 2 / bladeCount) * i;
                    const angle = pizza.angle + angleOffset;
                    const px = p.x + Math.cos(angle) * radius;
                    const py = p.y + Math.sin(angle) * radius;
                    
                    gameState.enemies.forEach(e => {
                        const hitRadius = 20 * pizza.size * globalSize;
                        if (Math.hypot(px - e.x, py - e.y) < hitRadius + e.radius) { 
                            if (Math.random() < 0.3) { 
                                e.hp -= dmg;
                                spawnDamageText(e.x, e.y, dmg);
                            } else {
                                e.hp -= dmg; 
                            }
                        }
                    });
                }
            }

            // 4. Cannoli Bazooka
            const cannoli = p.stats.weapons.cannoli;
            if (cannoli.active) {
                cannoli.cooldown = (cannoli.cooldown || 0) - dt;
                if (cannoli.cooldown <= 0) {
                    cannoli.cooldown = 2.0; 
                    const count = p.stats.projectileCount + (cannoli.count - 1);
                    const spread = 0.3;

                    for(let i=0; i<count; i++) {
                        let angleOffset = 0;
                        if (count > 1) angleOffset = (i - (count-1)/2) * spread;
                        const cos = Math.cos(angleOffset);
                        const sin = Math.sin(angleOffset);
                        const ndx = p.lastDir.dx * cos - p.lastDir.dy * sin;
                        const ndy = p.lastDir.dx * sin + p.lastDir.dy * cos;

                        gameState.projectiles.push({
                            id: Math.random(),
                            x: p.x, y: p.y,
                            dx: ndx, dy: ndy,
                            speed: 6, 
                            ownerId: pid,
                            life: 3.0,
                            type: 'cannoli', 
                            damage: cannoli.dmg * p.stats.damageMult,
                            scale: cannoli.size * globalSize
                        });
                    }
                }
            }
        }
    }
    
    // Projectiles
    for (let i = gameState.projectiles.length - 1; i >= 0; i--) {
        const proj = gameState.projectiles[i];
        proj.x += proj.dx * proj.speed;
        proj.y += proj.dy * proj.speed;
        proj.life -= dt;
        
        if (proj.life <= 0) {
            gameState.projectiles.splice(i, 1);
            continue;
        }
        
        let hit = false;
        const scale = proj.scale || 1;
        for (let j = gameState.enemies.length - 1; j >= 0; j--) {
            const enemy = gameState.enemies[j];
            const dist = Math.hypot(proj.x - enemy.x, proj.y - enemy.y);
            
            let hitRadius = enemy.radius + (5 * scale);
            if (proj.type === 'cannoli') hitRadius += (15 * scale); 

            if (dist < hitRadius) {
                enemy.hp -= proj.damage; 
                spawnDamageText(enemy.x, enemy.y, proj.damage);
                hit = true;
                 if (enemy.hp <= 0) {
                    gameState.killCount++; // Increment kills
                    const dropRoll = Math.random();
                    if (dropRoll < 0.05) { 
                        gameState.loot.push({ id: Math.random(), x: enemy.x, y: enemy.y, type: 'health', value: 25 });
                    } else {
                        gameState.loot.push({ id: Math.random(), x: enemy.x, y: enemy.y, type: 'xp', value: 10 });
                    }
                    gameState.enemies.splice(j, 1);
                }
                if (proj.type !== 'cannoli') break; 
            }
        }
        
        if (hit && proj.type !== 'cannoli') {
            gameState.projectiles.splice(i, 1);
        }
    }

    for (let i = gameState.damageTexts.length - 1; i >= 0; i--) {
        gameState.damageTexts[i].life -= dt;
        gameState.damageTexts[i].y -= dt * 10; 
        if (gameState.damageTexts[i].life <= 0) gameState.damageTexts.splice(i, 1);
    }

    enemySpawnTimer += dt;
    if (enemySpawnTimer > (2 - Math.min(1.5, gameState.level * 0.1)) && gameState.enemies.length < 50) { 
        spawnEnemy();
        enemySpawnTimer = 0;
    }

    gameState.enemies.forEach((enemy, index) => {
        if (enemy.hp <= 0) {
             gameState.loot.push({ id: Math.random(), x: enemy.x, y: enemy.y, type: 'xp', value: 10 });
             gameState.killCount++;
             gameState.enemies.splice(index, 1);
             return;
        }

        let nearest = null;
        let minDist = Infinity;

        for (const pid in gameState.players) {
            const p = gameState.players[pid];
            if (p.isGhost) continue;
            const dist = Math.hypot(p.x - enemy.x, p.y - enemy.y);
            if (dist < minDist) {
                minDist = dist;
                nearest = p;
            }
        }

        if (nearest) {
            const dx = nearest.x - enemy.x;
            const dy = nearest.y - enemy.y;
            const dist = Math.hypot(dx, dy);
            
            if (dist > 0) {
                enemy.x += (dx / dist) * enemy.speed;
                enemy.y += (dy / dist) * enemy.speed;
            }

            if (dist < 30 && !nearest.isDashing) { 
                nearest.hp -= 0.5; 
                if (nearest.hp <= 0) {
                    nearest.hp = 0;
                    nearest.isGhost = true;
                }
            }
        }
    });

    for (const ghostId in gameState.players) {
        const ghost = gameState.players[ghostId];
        if (!ghost.isGhost) continue;

        let beingRevived = false;
        for (const reviverId in gameState.players) {
            const reviver = gameState.players[reviverId];
            if (reviver.isGhost || reviver.id === ghost.id) continue;

            const dist = Math.hypot(ghost.x - reviver.x, ghost.y - reviver.y);
            if (dist < 40) {
                beingRevived = true;
                break;
            }
        }

        if (beingRevived) {
            ghost.reviveTimer += dt;
            if (ghost.reviveTimer >= 3) {
                ghost.isGhost = false;
                ghost.hp = ghost.maxHp * 0.5; 
                ghost.reviveTimer = 0;
            }
        } else {
            ghost.reviveTimer = Math.max(0, ghost.reviveTimer - dt);
        }
    }

    gameState.loot.forEach((item, lIdx) => {
         for (const pid in gameState.players) {
            const p = gameState.players[pid];
            if (p.isGhost) continue;
            const dist = Math.hypot(p.x - item.x, p.y - item.y);
            if (dist < 40) { 
                if (item.type === 'health') {
                    p.hp = Math.min(p.maxHp, p.hp + item.value);
                } else {
                    gameState.xp += item.value;
                }
                gameState.loot.splice(lIdx, 1);
                break;
            }
         }
    });

    socket.emit('gameState', { roomCode: myRoomCode, state: gameState });
    updateHUD();
    if (typeof render === 'function') render(); 
    requestAnimationFrame(hostGameLoop);
}

function spawnEnemy() {
    const levelScale = 1 + (gameState.level * 0.2);
    
    const types = [
        { type: 'Pizza', speed: 3, hp: 20 * levelScale, maxHp: 20 * levelScale, color: 'orange', radius: 15 },
        { type: 'Spaghetti', speed: 2, hp: 10 * levelScale, maxHp: 10 * levelScale, color: 'yellow', radius: 10 },
        { type: 'Noodle', speed: 1, hp: 50 * levelScale, maxHp: 50 * levelScale, color: 'beige', radius: 20 }
    ];
    const type = types[Math.floor(Math.random() * types.length)];
    
    let ex, ey;
    if (Math.random() < 0.5) {
        ex = Math.random() < 0.5 ? 0 : canvas.width;
        ey = Math.random() * canvas.height;
    } else {
        ex = Math.random() * canvas.width;
        ey = Math.random() < 0.5 ? 0 : canvas.height;
    }

    gameState.enemies.push({
        id: Math.random(),
        x: ex,
        y: ey,
        ...type
    });
}

function gameLoop() {
    if (!isGameRunning) return;
    
    const input = getPlayerInput();
    socket.emit('playerInput', { roomCode: myRoomCode, input });

    render();
    requestAnimationFrame(gameLoop);
}

function render() {
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    gameState.loot.forEach(item => {
        if (item.type === 'health') {
            drawGelato(item.x, item.y);
        } else {
            drawGabagool(item.x, item.y);
        }
    });
    
    if (gameState.projectiles) {
        gameState.projectiles.forEach(proj => {
            if (proj.type === 'cannoli') {
                drawCannoli(proj.x, proj.y, proj.dx, proj.dy, proj.scale);
            } else {
                drawMeatball(proj.x, proj.y, proj.scale);
            }
        });
    }

    gameState.enemies.forEach(enemy => {
        drawEnemy(enemy);
        drawHealthBar(enemy.x, enemy.y - enemy.radius - 10, enemy.hp, enemy.maxHp, 'red', 30);
    });

    for (const pid in gameState.players) {
        const p = gameState.players[pid];
        
        if (p.isGhost) ctx.globalAlpha = 0.5;
        
        if (p.isDashing) {
            ctx.save();
            ctx.strokeStyle = 'cyan';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 25, 0, Math.PI*2);
            ctx.stroke();
            ctx.restore();
        }
        
        drawPlayer(p);
        
        // Garlic Aura
        const garlic = p.stats.weapons.garlic;
        if (garlic && garlic.active && !p.isGhost) {
            const globalSize = p.stats.sizeMult || 1;
            const radius = 80 * garlic.size * globalSize;
            ctx.strokeStyle = 'rgba(255, 255, 200, 0.3)';
            ctx.fillStyle = 'rgba(255, 255, 200, 0.1)';
            ctx.beginPath();
            ctx.arc(p.x, p.y, radius, 0, Math.PI*2); 
            ctx.fill();
            ctx.stroke();
        }

        // Pizza Cutter
        const pizza = p.stats.weapons.pizzaCutter;
        if (pizza && pizza.active && !p.isGhost) {
            const globalSize = p.stats.sizeMult || 1;
            const radius = 70 * pizza.size * globalSize;
            const bladeCount = p.stats.projectileCount + (pizza.count - 1);
            
            for(let i=0; i<bladeCount; i++) {
                const angleOffset = (Math.PI * 2 / bladeCount) * i;
                const angle = (pizza.angle || 0) + angleOffset;
                const px = p.x + Math.cos(angle) * radius;
                const py = p.y + Math.sin(angle) * radius;
                drawPizzaCutter(px, py, angle, pizza.size * globalSize);
            }
        }

        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(p.name || p.role, p.x, p.y - 35);

        if (!p.isGhost) {
            drawHealthBar(p.x, p.y - 30, p.hp, p.maxHp, '#00ff00', 40);
            for(let i=0; i<p.maxDashes; i++) {
                ctx.fillStyle = i < p.dashCharges ? 'cyan' : '#333';
                ctx.beginPath();
                ctx.arc(p.x - 10 + (i*20), p.y + 30, 3, 0, Math.PI*2);
                ctx.fill();
            }
        }

        if (p.isGhost && p.reviveTimer > 0) {
            ctx.fillStyle = 'lime';
            ctx.fillRect(p.x - 15, p.y - 50, 30 * (p.reviveTimer / 3), 5);
        }

        ctx.globalAlpha = 1.0;
    }
    
    gameState.damageTexts.forEach(dt => {
        ctx.fillStyle = dt.color;
        ctx.font = 'bold 16px Courier New';
        ctx.globalAlpha = dt.life;
        ctx.fillText(dt.text, dt.x, dt.y);
        ctx.globalAlpha = 1.0;
    });

    const me = gameState.players[myPlayerId];
    if (me && me.isGhost) {
        reviveOverlay.classList.remove('hidden');
        reviveProgress.style.width = `${(me.reviveTimer / 3) * 100}%`;
    } else {
        reviveOverlay.classList.add('hidden');
    }
}

// --- Drawing Helpers ---

function drawHealthBar(x, y, hp, maxHp, color, width) {
    const height = 5;
    const pct = Math.max(0, hp / maxHp);
    ctx.fillStyle = '#333';
    ctx.fillRect(x - width/2, y, width, height);
    ctx.fillStyle = color;
    ctx.fillRect(x - width/2, y, width * pct, height);
    ctx.strokeStyle = 'black';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - width/2, y, width, height);
}

function drawPlayer(p) {
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'black'; ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.beginPath(); ctx.arc(p.x - 7, p.y - 5, 5, 0, Math.PI * 2); ctx.arc(p.x + 7, p.y - 5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'black';
    ctx.beginPath(); ctx.arc(p.x - 7, p.y - 5, 2, 0, Math.PI * 2); ctx.arc(p.x + 7, p.y - 5, 2, 0, Math.PI * 2); ctx.fill();

    if (p.role.includes('Gamadorn') || p.role.includes('Mario') || p.role.includes('Luigi')) {
        ctx.beginPath();
        ctx.moveTo(p.x - 10, p.y + 5);
        ctx.quadraticCurveTo(p.x, p.y - 5, p.x + 10, p.y + 5);
        ctx.quadraticCurveTo(p.x, p.y + 10, p.x - 10, p.y + 5);
        ctx.fillStyle = 'black'; ctx.fill();
    }

    if (p.role.includes('Gamadorn')) {
        ctx.fillStyle = '#222';
        ctx.fillRect(p.x - 15, p.y - 20, 30, 5); 
        ctx.fillRect(p.x - 10, p.y - 30, 20, 10); 
    } else if (p.role.includes('Mario') || p.role.includes('Luigi')) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 15, 12, Math.PI, 0);
        ctx.lineTo(p.x + 15, p.y - 15); 
        ctx.lineTo(p.x - 12, p.y - 15);
        ctx.fill();
    }
}

function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.type === 'Pizza') {
        ctx.beginPath(); ctx.moveTo(0, -e.radius); ctx.lineTo(e.radius, e.radius); ctx.lineTo(-e.radius, e.radius); ctx.closePath();
        ctx.fillStyle = '#ffcc00'; ctx.fill(); ctx.strokeStyle = '#cc6600'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#cc0000';
        ctx.beginPath(); ctx.arc(0, 5, 4, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(-5, -5, 3, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -2, 3, 0, Math.PI*2); ctx.fill();
    } else if (e.type === 'Spaghetti') {
        ctx.strokeStyle = '#ffffcc'; ctx.lineWidth = 3; ctx.beginPath();
        for(let i=0; i<5; i++) {
            ctx.moveTo(Math.random()*20-10, Math.random()*20-10);
            ctx.quadraticCurveTo(Math.random()*30-15, Math.random()*30-15, Math.random()*20-10, Math.random()*20-10);
        }
        ctx.stroke();
        ctx.fillStyle = '#663300';
        ctx.beginPath(); ctx.arc(-5, -5, 4, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(5, -5, 4, 0, Math.PI*2); ctx.fill();
    } else if (e.type === 'Noodle') {
        ctx.fillStyle = '#f5f5dc'; ctx.beginPath(); ctx.ellipse(0, 0, e.radius, e.radius/2, 0, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = '#d2b48c'; ctx.stroke();
        ctx.strokeStyle = 'black'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(-2, 2); ctx.moveTo(10, -5); ctx.lineTo(2, 2); ctx.stroke();
    }
    ctx.restore();
}

function drawGabagool(x, y) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ff9999'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'white'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.moveTo(-3, 3); ctx.lineTo(3, -3); ctx.stroke();
    ctx.restore();
}

function drawMeatball(x, y, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#8B4513'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5e2f0d'; ctx.beginPath(); ctx.arc(-2, -2, 2, 0, Math.PI*2); ctx.fill();
    ctx.restore();
}

function drawCannoli(x, y, dx, dy, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.scale(scale, scale);
    ctx.fillStyle = '#D2B48C';
    ctx.fillRect(-15, -8, 30, 16);
    // Cream filling
    ctx.fillStyle = '#FFF';
    ctx.beginPath(); ctx.arc(-15, 0, 6, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(15, 0, 6, 0, Math.PI*2); ctx.fill();
    // Chips
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(-15, 2, 2, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -2, 2, 0, Math.PI*2); ctx.fill();
    ctx.restore();
}

function drawPizzaCutter(x, y, angle, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * 2); 
    ctx.scale(scale, scale);
    ctx.fillStyle = '#C0C0C0';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#666'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#cc0000';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI*2); ctx.fill();
    ctx.restore();
}

function drawGelato(x, y) {
    ctx.save();
    ctx.translate(x, y);
    // Cone
    ctx.fillStyle = '#F4A460';
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(6, -2); ctx.lineTo(-6, -2); ctx.fill();
    // Scoops (Italian Flag colors!)
    ctx.fillStyle = '#008000'; ctx.beginPath(); ctx.arc(-4, -5, 5, 0, Math.PI*2); ctx.fill(); 
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0, -8, 5, 0, Math.PI*2); ctx.fill(); 
    ctx.fillStyle = '#FF0000'; ctx.beginPath(); ctx.arc(4, -5, 5, 0, Math.PI*2); ctx.fill(); 
    ctx.restore();
}
