game.AddParticles("particles/drg_googoogaga.pcf")

-- Your actual particle names from the PCF file
local particlename = {
    "DRG_BIG_GOOGOO_LAND",
    "DRG_BIG_GOOGOO_LAND_a",
    "DRG_BIG_GOOGOO_LAND_b", 
    "DRG_BIG_GOOGOO_LAND_c",
    "DRG_BIG_GOOGOO_MELEE",
    "DRG_BIG_GOOGOO_MELEE_a",
    "DRG_BIG_GOOGOO_MELEE_b",
    "DRG_BIG_GOOGOO_MELEE_c",
    "DRG_BIG_GOOGOO_MELEE_d"
}

for _, v in ipairs(particlename) do 
    PrecacheParticleSystem(v) 
end

if not DrGBase then return end
ENT.Base = "drgbase_nextbot"

ENT.PrintName = "GOOGOOGAGA ROACH"  
ENT.Category = "GOO GOO GAGA"
ENT.Models = {"models/googoo_gaga_roach.mdl"}
ENT.Skins = {0}
ENT.ModelScale = 1

ENT.BloodColor = BLOOD_COLOR_RED
ENT.RagdollOnDeath = true
ENT.SightRange = 40000
ENT.Omniscient = true
ENT.CollisionBounds = Vector(26.3, 26.3, 115)
ENT.StepHeight = 30
ENT.MaxYawRate = 300

ENT.Weapons = {""}
ENT.WeaponAccuracy = 0.01
ENT.HealthRegen = 100

AddCSLuaFile()
DrGBase.AddNextbot(ENT)

ENT.FallDamage = false
ENT.RangeAttackRange = 6500
ENT.MeleeAttackRange = 120
ENT.ReachEnemyRange = 30
ENT.SpotDuration = 10
ENT.Factions = { "FACTION_GOOGOOGAGA" }
ENT.Frightening = false
ENT.AllyDamageTolerance = 0.001
ENT.AfraidDamageTolerance = 0.02
ENT.NeutralDamageTolerance = 0.1

ENT.UseWalkframes = false
ENT.SpawnHealth = 500000
ENT.WalkSpeed = 615
ENT.RunSpeed = 3500
ENT.Acceleration = 1500
ENT.IdleAnimRate = 1

ENT.WalkAnimation = ACT_WALK
ENT.WalkAnimRate = 1
ENT.RunAnimation = ACT_RUN
ENT.RunAnimRate = 1
ENT.IdleAnimation = "idle"
ENT.JumpAnimation = ACT_JUMP
ENT.JumpAnimRate = 1.6

ENT.OnSpawnSounds = {""}
ENT.OnIdleSounds = {""}
ENT.IdleSoundDelay = 2
ENT.OnDamageSounds = {""}			
ENT.OnDeathSounds = {""}
ENT.OnDownedSounds = {}
ENT.Footsteps = {}

ENT.ClimbLadders = false
ENT.UseWeapons = false
ENT.DropWeaponOnDeath = false
ENT.AcceptPlayerWeapons = false

ENT.EyeBone = "eye.R"
ENT.EyeOffset = Vector(0, 0, 0)
 
ENT.PossessionEnabled = true
ENT.PossessionMovement = POSSESSION_MOVE_1DIR
ENT.PossessionViews = {
    {
        offset = Vector(0, 0, 0),
        distance = 850
    }
}
   
ENT.PossessionBinds = {
    [IN_ATTACK] = {{
        coroutine = true,
        onkeydown = function(self)
            self:PlaySequenceAndMove("Attack "..math.random(1, 5), 1, function(self,cycle) end)
        end
    }},
    [IN_ATTACK2] = {{
        coroutine = true,
        onkeydown = function(self)
            self:PlaySequenceAndMove("Draw", 1, function(self,cycle) end)
        end
    }}, 
    [IN_JUMP] = {{
        coroutine = true,
        onkeydown = function(self)	
            self:Jump(1150)
        end
    }}
}

-- Store particle lists
ENT.LandParticles = {
    "DRG_BIG_GOOGOO_LAND",
    "DRG_BIG_GOOGOO_LAND_a",
    "DRG_BIG_GOOGOO_LAND_b", 
    "DRG_BIG_GOOGOO_LAND_c"
}

ENT.MeleeParticles = {
    "DRG_BIG_GOOGOO_MELEE",
    "DRG_BIG_GOOGOO_MELEE_a",
    "DRG_BIG_GOOGOO_MELEE_b",
    "DRG_BIG_GOOGOO_MELEE_c",
    "DRG_BIG_GOOGOO_MELEE_d"
}

if SERVER then

function ENT:OnLandOnGround() 
    local particle = self.LandParticles[math.random(1, #self.LandParticles)]
    ParticleEffect(particle, self:GetPos() + Vector(0, 0, 10), self:GetAngles(), self)

    self:EmitSound("googoogagab/chain_frost_impact"..math.random(1, 4)..".wav", 150, 60, 1)
end

function ENT:OnSpawn() end
		
function ENT:OnIdle()
    self:Wait(math.random(3,4))
end
	  
function ENT:OnReachedPatrol()
    self:Wait(math.random(3,4))
end

function ENT:OnTakeDamage(dmginfo, hitgroup) 
    if (dmginfo:GetDamageType() == 67108865 or dmginfo:GetDamageType() == 67108864) then 
        return 0 
    end
    if dmginfo:GetAttacker():IsPlayer() then
        dmginfo:ScaleDamage(10)
    end
end

function ENT:OnFatalDamage() end
function ENT:FlyAndBOMB() end

function ENT:CustomInitialize()
    self.IDLELOOPSOUNDID = self.PrintName.."_idle_loop"
    
    sound.Add({
        name = self.IDLELOOPSOUNDID,
        channel = CHAN_STATIC,
        volume = 0.6,
        level = 150,
        pitch = 100,
        sound = {
            "googootank/tank.wav"
        }
    })
    
    self.NextBOMB = CurTime() + 0.8
    self:EmitSound(self.IDLELOOPSOUNDID)
    
        
    self.NextSTEP = 0
    self.PainSound = true 	  
    self.CanAttack = true
    self.CURSTEP = 1 
    self.CanTransform = false
    
    timer.Simple(9, function()
        if IsValid(self) then
            self.CanTransform = true
        end
    end)

    self:SetDefaultRelationship(D_HT)
    self:SetAttack("Bite 1", true)	
    
    self.NextPOOP = 0
    self.NextKisbCHECKD = CurTime() + 0.2
    self.NextVictoryD = CurTime() + 1
    self.NextDoorCheck = CurTime() + 0.2
    self.DashD = CurTime() + 0.03
    self.WALKEF = CurTime() + 0.5
end

function ENT:SpawnMarchingDuck(pos) end

function ENT:OnMeleeAttack(enemy)
    if self.CanAttack == false then return end
    
    -- Don't put particle here, it's unreliable
    -- We'll use HandleAnimEvent with "Melee" instead
    
    if self:GetForward():Dot((self:GetEnemy():GetPos() - self:GetPos()):GetNormalized()) > math.cos(math.rad(30)) then 
        if math.random(1,3) != 1 then
            if math.random(1,5) != 1 then
                self:PlaySequenceAndMove("Attack "..math.random(1,4), 1, self.FaceEnemy)
            else
                if math.random(1, 15) == 1 then
                    self:FlyAndBOMB()
                end
            end
        else
            if self.CanUseJumpScare != false and self:EatableENTSizeChecker(self.EnemyPos) < self:EatableENTSizeChecker(self) then
                self.CanUseJumpScare = false
                self:PlaySequenceAndMove("JumpScare", 1, self.FaceEnemy)	
                timer.Simple(15, function()
                    if IsValid(self) then
                        self.CanUseJumpScare = true
                    end
                end)
            end
        end
    end
end

function ENT:OnRangeAttack(enemy) end

function ENT:OnDeath(dmg, hitgroup)  
    self:EmitSound("googoogaga_female/weaver_death.wav", 150, 100, 1)
    self:CustomOnDeathOrRemove()
end

function ENT:CustomOnDeathOrRemove()
    timer.Remove("SoundLoop_"..self:EntIndex())
    
    self:StopSound("OnSpawn")
    self:StopSound("IdleLOOP")
    self:StopSound("Sink")
    self:StopSound("Dmg")
    self:StopSound("Preatt")
    self:StopSound("Charge1")
    self:StopSound("TsunamiBLAST")
    self:StopSound("ChargeTsunami")
    self:StopSound("SONICTAPES_IDLELOOPBTREE11")
    self:StopSound("SONIC_TAPES_SKILL")
    
    if IsValid(self.Sky) then
        self.Sky:Remove()
    end
    if IsValid(self.Fog) then
        self.Fog:Remove()
    end
    
    for M = 1, 6 do
        self:StopSound(self.IDLELOOPSOUNDID)
    end
end

function ENT:OnRemove()
    self:CustomOnDeathOrRemove()
end

function ENT:CustomThink()
    if IsValid(self) then
        self:RemoveAllDecals()
    end
    
    if self.HasTransformed != false then
        if CurTime() > self.NextKisbCHECKD then
            self.NextKisbCHECKD = CurTime() + 0.2
            
            local pls = player.GetAll()
            for M = 1, #pls do
                if pls[M]:GetPos():Distance(self:GetPos()) < 5300 and pls[M]:Visible(self) != false and pls[M]:GetEyeTrace().Entity == self then
                    if pls[M]:DrG_ButtonDown(KEY_B) then
                        if CurTime() > self.NextVictoryD then
                            self:CallInCoroutine(function(self, delay)
                                if delay > 0.3 then return end
                                self:PlaySequenceAndMove("Jumpscare", 1.4, self.FaceEnemy)	
                                self.NextVictoryD = CurTime() + 1
                            end)
                        end
                    end
                end
            end
        end
    end

    if IsValid(self) and IsValid(self:GetEnemy()) then
        self.EnemyPos = self:GetEnemy()
        self.EnemyDist = self:GetPos():Distance(self:GetEnemy():GetPos())
    end	
    
    if CurTime() > self.NextDoorCheck and GetConVarNumber("ai_disabled") == 0 then
        self.NextDoorCheck = CurTime() + 0.2
        
        for k, v in pairs(ents.FindInSphere(self:GetPos() + self:GetForward() * 100, 55)) do
            if IsValid(v) then			 
                if v:GetClass() == "prop_door_rotating" or v:GetClass() == "func_door_rotating" or v:GetClass() == "func_door" then
                    v:SetNotSolid(true)
                    v:Fire("open") 
                end
            end
        end	
    end
end

function ENT:FreezePlayer(ent)
    if IsValid(self.cent) then
        self.cent:Remove()
    end
    
    if ent:IsPlayer() then
        ent:Freeze(true)
        ent:SetNoDraw(true)
        self:SetIgnored(ent, true)

        self.cent = ents.Create("prop_physics")
        self.cent:SetModel("models/dav0r/camera.mdl")
        self.cent:SetPos(self:GetAttachment(self:LookupAttachment("Jumpscare")).Pos)
        self.cent:SetRenderMode(1)
        self.cent:Fire("SetParentAttachment", "Jumpscare")
        self.cent:SetColor(Color(255, 255, 255, 0))
        self.cent:DrawShadow(false)
        self.cent:SetMoveType(MOVETYPE_NONE)
        self.cent:SetParent(self)

        if !IsValid(self.cent) then return end
        ent:SetViewEntity(self.cent)
    end
end

function ENT:LightsOFFSKBTDJUPGR()
    if !IsValid(self.Sky) then	
        self.Sky = ents.Create("edit_sky")
        self.Sky:SetPos(self:GetPos())
        self.Sky:SetTopColor(Vector(0, 0, 0))
        self.Sky:SetBottomColor(Vector(0, 0, 0))
        self.Sky:SetDuskColor(Vector(0, 0, 0))
        self.Sky:SetSunSize(0)
        self.Sky:SetStarTexture("skybox/starfield")
        self.Sky:SetNoDraw(true)
        self.Sky:Spawn()	
    else
        self.Sky:Remove()
    end

    if !IsValid(self.Fog) then	
        self.Fog = ents.Create("edit_fog") 
        self.Fog:SetPos(self:GetPos())
        self.Fog:SetFogStart(0.0)
        self.Fog:SetFogEnd(30)
        self.Fog:SetDensity(0.95)
        self.Fog:SetNoDraw(true)
        self.Fog:SetFogColor(Vector(0.00, 0.00, 0.00))
        self.Fog:Spawn()		
        self.Fog:Activate()
    else
        self.Fog:Remove()
    end

    if IsValid(ents.FindByClass("light_environment")[1]) then
        ents.FindByClass("light_environment")[1]:Fire("FadeToPattern", 'Z')
    end
end

function ENT:HandleAnimEvent(a, b, c, d, e)
    if e == "Step" then
        self:EmitSound("steps/sn_step_dirt_0"..math.random(1, 5)..".wav", 110, 100, 1) 
    elseif e == "Preatt" then
        if CurTime() > self.WALKEF and math.random(1, 2) == 1 then
            self.WALKEF = CurTime() + 1.5	
            self:EmitSound("", 110, 100, 1) 
        end
    elseif e == "Melee" then
        -- THIS is where we put the melee particle - it ALWAYS plays when the melee animation hits this point
        local particle = self.MeleeParticles[math.random(1, #self.MeleeParticles)]
        ParticleEffect(particle, self:GetPos() + self:GetForward() * 50 + Vector(0, 0, 30), self:GetAngles(), self)
        
        if IsValid(self) then
            self.NextCrit = 0 
            self:Attack({
                damage = 65100 * (self:GetModelScale() / 2),
                type = DMG_SLASH,
                range = 256 * self:GetModelScale(),
                push = true,
                force = Vector(120, 0, 30) 
            }, function(self, hit) 
                if (#hit > 0) then	
                    self:EmitSound("googoogaga_female/attack"..math.random(1, 2)..".wav", 150, 60, 1)		
                else
                    self:EmitSound("npc/zombie/claw_miss"..math.random(1, 2)..".wav", 100, 100, 1)
                end
            end)
        end
    end	
end

function ENT:CalculateCurve(startPos, endPos, projVel)
    local result = Vector(endPos.x - startPos.x, endPos.y - startPos.y, 0)
    local pos_x = result:Length()
    local pos_y = endPos.z - startPos.z
    local grav = physenv.GetGravity():Length()
    local sqrtcalc1 = (projVel * projVel * projVel * projVel)
    local sqrtcalc2 = grav * ((grav * (pos_x * pos_x)) + (2 * pos_y * (projVel * projVel)))
    local calcsum = sqrtcalc1 - sqrtcalc2
    if calcsum < 0 then
        calcsum = math.abs(calcsum)
    end
    local angsqrt = math.sqrt(calcsum)
    local angpos = math.atan(((projVel * projVel) + angsqrt) / (grav * pos_x))
    local angneg = math.atan(((projVel * projVel) - angsqrt) / (grav * pos_x))
    local pitch = 1
    if angpos > angneg then
        pitch = angneg
    else
        pitch = angpos
    end
    result.z = math.tan(pitch) * pos_x
    return result:GetNormal() * projVel
end

function ENT:EatableENTSizeChecker(EatAble)
    if IsValid(EatAble) then
        self.enemy_BoxMin, self.enemy_BoxMax = EatAble:OBBMins(), EatAble:OBBMaxs()				
        self.enemy_SizeX = (math.abs(self.enemy_BoxMin.x) + math.abs(self.enemy_BoxMax.x))
        self.enemy_SizeY = (math.abs(self.enemy_BoxMin.y) + math.abs(self.enemy_BoxMax.y))
        self.enemy_SizeZ = (math.abs(self.enemy_BoxMin.z) + math.abs(self.enemy_BoxMax.z))		 
        return self.enemy_SizeZ
    end
end

end