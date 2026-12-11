let board, ctx;
const boardWidth = 360, boardHeight = 640;
const birdWidth = 34, birdHeight = 24;
let birdX = boardWidth / 8, birdY = boardHeight / 2;
let birdImg, bird = { x: birdX, y: birdY, width: birdWidth, height: birdHeight };

let pipes = [], pipeWidth = 64, pipeHeight = 512, pipeX = boardWidth;
let topPipeImg, bottomPipeImg;

let gravity = 0.4, velocityY = 0, velocityX = -2, isGameStarted = false, gameOver = false, score = 0;

let flapSound = new Audio('./assets/sound/flap.mp3');
let passPipeSound = new Audio('./assets/sound/pass_pipe.mp3');
let deathSound = new Audio('./assets/sound/gameover.mp3');
let swooshSound = new Audio('./assets/sound/swoosh.mp3');

let pipeInterval, animationId;
let messageImg;
let lastFrameTime = null;
let birdRotation = 0;
let wingPhase = 0;
let idleTime = 0;
let gameLoaded = false;

function playSound(sound) {
    sound.currentTime = 0;
    const playback = sound.play();

    if (playback && typeof playback.catch === "function") {
        playback.catch(() => {});
    }
}

function drawBird(deltaTime) {
    wingPhase += deltaTime * (isGameStarted ? 22 : 9);
    idleTime += deltaTime;

    const targetRotation = isGameStarted
        ? Math.max(-0.45, Math.min(1.25, velocityY * 0.1))
        : 0;

    const smoothing = 1 - Math.exp(-12 * deltaTime);
    birdRotation += (targetRotation - birdRotation) * smoothing;

    const bob = isGameStarted ? 0 : Math.sin(idleTime * 4) * 5;

    ctx.save();
    ctx.translate(
        bird.x + bird.width / 2,
        bird.y + bird.height / 2 + bob
    );
    ctx.rotate(birdRotation);

    if (birdImg.complete && birdImg.naturalWidth > 0) {
        ctx.drawImage(
            birdImg,
            -bird.width / 2,
            -bird.height / 2,
            bird.width,
            bird.height
        );
    }

    const wingAngle = Math.sin(wingPhase) * 0.65;

    ctx.save();
    ctx.translate(-5, 3);
    ctx.rotate(wingAngle);
    ctx.fillStyle = "#ffe08a";
    ctx.strokeStyle = "#654321";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

window.onload = function () {
    board = document.getElementById("board");
    board.width = boardWidth;
    board.height = boardHeight;
    ctx = board.getContext("2d");

    birdImg = new Image();
    birdImg.src = "./assets/images/flappybird.png";

    topPipeImg = new Image();
    topPipeImg.src = "./assets/images/toppipe.png";
    
    bottomPipeImg = new Image();
    bottomPipeImg.src = "./assets/images/bottompipe.png";

    messageImg = document.getElementById("message-image");

    document.getElementById('start-button').addEventListener('click', loadGame);
    document.getElementById('restart-button').addEventListener('click', restartGame);
    
    board.style.touchAction = "none";
    board.tabIndex = 0;

    board.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || event.button !== 0) return;

        event.preventDefault();
        board.focus({ preventScroll: true });
        jump();
    });

    document.addEventListener("keydown", (event) => {
        const isFlapKey =
            event.code === "Space" ||
            event.code === "ArrowUp" ||
            event.code === "KeyW";

        if (!isFlapKey) return;

        const target = event.target;
        const isEditing =
            target instanceof HTMLElement &&
            (target.isContentEditable ||
             target.tagName === "INPUT" ||
             target.tagName === "TEXTAREA" ||
             target.tagName === "SELECT");

        if (isEditing) return;

        event.preventDefault();

        if (!event.repeat) {
            jump();
        }
    });
}

function loadGame() {
    cancelAnimationFrame(animationId);
    clearInterval(pipeInterval);

    gameLoaded = true;
    gameOver = false;
    isGameStarted = false;

    pipes = [];
    velocityY = 0;
    score = 0;

    bird.x = birdX;
    bird.y = birdY;

    birdRotation = 0;
    wingPhase = 0;
    idleTime = 0;
    lastFrameTime = null;

    document.getElementById("main-menu").style.display = "none";
    document.getElementById("gameover-menu").style.display = "none";
    messageImg.style.display = "block";

    playSound(swooshSound);

    board.focus({ preventScroll: true });
    animationId = requestAnimationFrame(update);
}

function startGame() {
    if (!gameLoaded || isGameStarted || gameOver) return;

    isGameStarted = true;
    velocityY = -6;
    birdRotation = -0.4;

    playSound(flapSound);

    clearInterval(pipeInterval);
    pipeInterval = setInterval(addPipes, 1500);

    messageImg.style.display = "none";
}

function update(timestamp) {
    if (gameOver || !gameLoaded) return;

    const deltaTime = lastFrameTime === null
        ? 0
        : Math.min((timestamp - lastFrameTime) / 1000, 0.05);

    lastFrameTime = timestamp;

    ctx.clearRect(0, 0, board.width, board.height);

    if (isGameStarted) {
        const steps = Math.max(1, Math.ceil(deltaTime * 120));
        const frameStep = deltaTime * 60 / steps;

        for (let step = 0; step < steps; step++) {
            velocityY = Math.min(
                velocityY + gravity * frameStep,
                10
            );

            bird.y += velocityY * frameStep;

            if (bird.y < 0) {
                bird.y = 0;
                velocityY = Math.max(0, velocityY);
            }

            for (const pipe of pipes) {
                pipe.x += velocityX * frameStep;

                if (isCollision(bird, pipe)) {
                    endGame();
                    break;
                }
            }

            if (gameOver) break;

            if (bird.y + bird.height >= board.height) {
                bird.y = board.height - bird.height;
                endGame();
                break;
            }
        }

        if (!gameOver) {
            for (const pipe of pipes) {
                if (!pipe.passed && bird.x > pipe.x + pipe.width) {
                    pipe.passed = true;
                    score += 0.5;

                    if (Number.isInteger(score)) {
                        playSound(passPipeSound);
                    }
                }
            }
        }

        pipes = pipes.filter(
            (pipe) => pipe.x + pipe.width >= 0
        );
    }

    for (const pipe of pipes) {
        if (pipe.img.complete && pipe.img.naturalWidth > 0) {
            ctx.drawImage(
                pipe.img,
                pipe.x,
                pipe.y,
                pipe.width,
                pipe.height
            );
        }
    }

    drawBird(deltaTime);

    ctx.save();
    ctx.fillStyle = "white";
    ctx.strokeStyle = "#292929";
    ctx.lineWidth = 4;
    ctx.font = "bold 45px sans-serif";
    ctx.textAlign = "center";
    ctx.strokeText(Math.floor(score), board.width / 2, 60);
    ctx.fillText(Math.floor(score), board.width / 2, 60);
    ctx.restore();

    if (!gameOver) {
        animationId = requestAnimationFrame(update);
    }
}

function addPipes() {
    if (gameOver || !isGameStarted) return;
    let gap = boardHeight / 4;
    let randomY = -pipeHeight / 4 - Math.random() * (pipeHeight / 2);

    pipes.push({ img: topPipeImg, x: pipeX, y: randomY, width: pipeWidth, height: pipeHeight, passed: false });
    pipes.push({ img: bottomPipeImg, x: pipeX, y: randomY + pipeHeight + gap, width: pipeWidth, height: pipeHeight, passed: false });
}

function jump() {
    if (!isGameStarted) {
        startGame();
    } else if (!gameOver) {
        velocityY = -6;
        flapSound.play();
    } else {
        restartGame();
    }
}

function isCollision(bird, pipe) {
    return bird.x < pipe.x + pipe.width &&
           bird.x + bird.width > pipe.x &&
           bird.y < pipe.y + pipe.height &&
           bird.y + bird.height > pipe.y;
}

function endGame() {
    gameOver = true;
    clearInterval(pipeInterval);
    deathSound.play();
    document.getElementById('gameover-menu').style.display = 'flex';
    document.getElementById('final-score').textContent = Math.floor(score);
}

function restartGame() {
    gameOver = false;
    pipes = [];
    velocityY = 0;
    score = 0;
    bird.y = birdY;
    document.getElementById('gameover-menu').style.display = 'none';
    
    messageImg.style.display = 'block';  // Show the message when restarting the game

    loadGame();
}