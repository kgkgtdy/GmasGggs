game.AddParticles("particles/DRG_POPP3_WORM_MECHA.pcf")
 
  
local particlename = {
		"DRG_POPP3_MECHAWORM_CONTACT",
		"DRG_POPP3_MECHAWORM_LASER",
		"DRG_POPP3_MECHAWORM_LASER_IMPACT",
		"DRG_POPP3_MECHAWORM_MUZ",
		"DRG_POPP3_MECHAWORM_PROJ",
		"DRG_POPP3_MECHAWORM_PROJ_EXP",
		"DRG_POPP3_MECHAWORM_FIREBRETHE",
		"DRG_POPP3_MECHAWORM_SEG_fall"

	}
for _,v in ipairs(particlename) do PrecacheParticleSystem(v) end

game.AddParticles("particles/DRG_POPP3_WORM_SC.pcf")
 
  
local particlename = {
		"DRG_POPP3_BIGWORM_BITE",
		"DRG_POPP3_BIGWORM_BITE_CRIT",
		"DRG_POPP3_BIGWORM_BITE_CRIT_BUFF"

	}
for _,v in ipairs(particlename) do PrecacheParticleSystem(v) end



if not DrGBase then return end -- return if DrGBase isn't installed
ENT.Base = "drgbase_nextbot" -- DO NOT TOUCH (obviously)

-- Misc --
ENT.PrintName = "Goo Goo Worm"  
ENT.Category = "GOO GOO GAGA"
ENT.Models = {"models/googoogaga_worm.mdl"}
ENT.Skins = {0}
ENT.ModelScale = 1
ENT.BloodColor = DONT_BLEED
ENT.RagdollOnDeath = true

ENT.SightRange = 50000
ENT.Omniscient = true

ENT.CollisionBounds = Vector(15, 15, 150)
ENT.StepHeight = 30
 

//ENT.OnIdleSounds
 
ENT.MaxYawRate = 160
-- Weapons --
ENT.Weapons = {""}
ENT.WeaponAccuracy = 0.01

ENT.HealthRegen = 600

-- DO NOT TOUCH --
AddCSLuaFile()
DrGBase.AddNextbot(ENT)

-- Stats --
ENT.FallDamage = false

-- AI --
ENT.RangeAttackRange = 100000
ENT.MeleeAttackRange = 210


//ENT.AvoidEnemyRange = 0
ENT.SpotDuration = 110

 
ENT.Factions = { "FACTION_HUNGRYWORM" }

ENT.Frightening = false
ENT.AllyDamageTolerance = 0.001
ENT.AfraidDamageTolerance = 0.02
ENT.NeutralDamageTolerance = 0.1

 
 

-- Movements/animations --
ENT.UseWalkframes = false

ENT.SpawnHealth = 1700000
ENT.WalkSpeed = 600
ENT.RunSpeed = 1300
 
 
ENT.IdleAnimRate = 1

ENT.JumpHeight = 2700
 
ENT.WalkAnimation = ACT_WALK
ENT.WalkAnimRate = 1
ENT.RunAnimation =  ACT_WALK
ENT.RunAnimRate = 2
ENT.IdleAnimation = ACT_IDLE
ENT.IdleAnimRate = 1

ENT.JumpAnimation =  ACT_IDLE

ENT.JumpAnimRate = 1

ENT.OnSpawnSounds = {""}
ENT.OnIdleSounds = {""}
ENT.IdleSoundDelay = 2

ENT.Acceleration = 1000

ENT.OnDamageSounds = {""}
					
 
ENT.OnDeathSounds = {""}
ENT.OnDownedSounds = {}
ENT.Footsteps = {}

-- Climbing --
ENT.ClimbLadders = false

-- Weapons --
ENT.UseWeapons = false
ENT.DropWeaponOnDeath = false
ENT.AcceptPlayerWeapons = false

-- Detection --
ENT.EyeBone = "spine.018"
 

ENT.EyeOffset = Vector(0, 0, 0)
 
-- Possession --
ENT.PossessionEnabled = true
ENT.PossessionMovement = POSSESSION_MOVE_1DIR
ENT.PossessionViews = {
	{
	  offset = Vector(0, 0, 10),
	  distance = 900
	}
}
   
 
 




ENT.PossessionBinds = {
	[IN_ATTACK] = {{
	  coroutine = true,
	  onkeydown = function(self)
		  self:PlaySequenceAndMove("Attack 1", 2,function(self,cycle) end)		 
	  end
	}},
 
  [IN_RELOAD] = {{
    coroutine = true,
    onkeydown = function(self)
		self:PlaySequenceAndMove("Attack 2", 1,function(self,cycle) end)		 
    end
  }},
  [IN_JUMP] = {{
    coroutine = true,
    onkeydown = function(self)	
		self:Jump()
	 
    end
  }}
}




if SERVER then

 
	function ENT:OnTakeDamage(dmginfo,hitgroup ) 

		if (dmginfo:GetDamageType() == 67108865 or dmginfo:GetDamageType() ==  67108864) then 
			return 0 
		end
		
		if dmginfo:GetAttacker():IsPlayer() then
			dmginfo:ScaleDamage(8)
		end
		dmginfo:ScaleDamage(0.65)

		if CurTime()> self.NextFLIGHTM then
			 
			if math.random(1, 5) == 1 then
				self.FlightM = true
				self.NextFLIGHTM = CurTime()+125

				timer.Simple(85, function()
					if IsValid(self) then
						self.FlightM = false
					end
				end)
			end
		end

	end

function ENT:HPPERC(ent) 
	return ent:Health()/(ent:GetMaxHealth()/100)	 
end



function ENT:OnContact(ent)
 
end
 
 


function ENT:OnIdle()
	self:AddPatrolPos(self:RandomPos(math.random(700,1200)))
end
	  
function ENT:OnReachedPatrol()

	if math.random(1,2) == 1 then
		self:AddPatrolPos(self:RandomPos(math.random(700,1200)))
	else
		self:Wait(math.random(1,2))
	end


end
	  


function ENT:Use()
 
end


function ENT:TobyTrain_ADD_Carriage(ID, MDL,POS,ANG,HP,DIST)
 
 
	local TEMP_SEGMENT = ents.Create("prop_dynamic")
	TEMP_SEGMENT:SetModel(MDL)
	TEMP_SEGMENT:SetPos(POS)
	TEMP_SEGMENT:SetOwner(self)
	TEMP_SEGMENT:SetAngles(ANG)
	TEMP_SEGMENT:Fire("SetParentAttachment","TEST")
	TEMP_SEGMENT:Spawn()
	TEMP_SEGMENT:SetOwner(self)
 
 
 
	TEMP_SEGMENT:SetModelScale(self:GetModelScale())
 	TEMP_SEGMENT:SetSolid(SOLID_NONE)
  	TEMP_SEGMENT:SetCollisionGroup(COLLISION_GROUP_DISSOLVING)

 

	return TEMP_SEGMENT
end



hook.Add("PlayerDeath", "HUNGRYWORMEATSPLAYER", function(victim, inflictor, attacker)
	if attacker:GetClass() == "npc_hungryworm" then
		attacker:SetNW2Int("HUNGRYWORM_LVL", attacker:GetNW2Int("HUNGRYWORM_LVL")+1 )	 	
  	end

end)



function ENT:CustomInitialize()
	
	self.HUNGLVL = 1
	self:SetNW2Int("HUNGRYWORM_LVL", self.HUNGLVL)

	self.SEGLIMI = 40


	self.NextFLIGHTM = 0

	self.ExtraGunModel1 = ents.Create("prop_dynamic")
	self.ExtraGunModel1:SetParent(self)
	self.ExtraGunModel1:SetModel("models/hungry worm.mdl")
	self.ExtraGunModel1:SetPos(self:GetPos())
	self.ExtraGunModel1:SetOwner(self)
	self.ExtraGunModel1:SetModelScale(self:GetModelScale())
	self.ExtraGunModel1:SetCollisionGroup(COLLISION_GROUP_IN_VEHICLE)
	self.ExtraGunModel1:Spawn()
	self.ExtraGunModel1:Activate()
	self.ExtraGunModel1:SetNoDraw(true)
	self.ExtraGunModel1:SetSolid(SOLID_NONE)
	self.ExtraGunModel1:SetParent( self, 0 )
	self.ExtraGunModel1:SetMoveType( MOVETYPE_NONE )
	self.ExtraGunModel1:SetLocalPos( Vector( 0, 0, 0 ) )
	self.ExtraGunModel1:SetLocalAngles( Angle( 0, 0, 0 ) )
	self.ExtraGunModel1:AddEffects( EF_BONEMERGE )

	self.loco:SetGravity(10)

	self:SetMaxYawRate(160)


	self.FlightM = false

	self.HasTransformed = false

	self.NextBloodD = 0
 
	self.NextPJ = 0

	self.NextVictoryD = 0
	
	self:SetBodygroup(0, 0)

	// Rel
	self:SetDefaultRelationship(D_HT)
	self.NextDoorCheck = 0
 

	self.DamagetoSTUN = self:Health()-self:GetMaxHealth()*0.3
	self.NexStunD = 0
	self.Nekopunch = false
	self.FarSkill = 0
	self.NextSpeedCHECK = 0

	self.CanAttack = true
	self.NextJumpD = 0


	self.SegmentDistance = 115
	self.Segments = {}

	local TEMP_PREVSEGMENT = self
	table.insert(self.Segments,self)

	self.JumpedTOBY = false


	local TEMP_SegmentCount = 5
 
	for S=1, TEMP_SegmentCount do

		TEMP_MDLNAME = "models/googoogaga_worm_seg.mdl"
	
		local TEMP_ENT = self:TobyTrain_ADD_Carriage(
			S,
			TEMP_MDLNAME,
			TEMP_PREVSEGMENT:GetPos()-(TEMP_PREVSEGMENT:GetForward()*120)+ (self:GetUp()*-10),
			TEMP_PREVSEGMENT:GetAngles(),
			155)
		
		table.insert(self.Segments,TEMP_ENT)
		self:DeleteOnRemove(TEMP_ENT)
 
		constraint.NoCollide(TEMP_PREVSEGMENT,TEMP_ENT)
		TEMP_PREVSEGMENT = TEMP_ENT
 
		constraint.NoCollide(TEMP_PREVSEGMENT,TEMP_ENT)
	end

	self.DeadlyStreamAttack = 0
	self.NextVecChange = 0
	self.flyvelvec = self:GetForward()*-500+self:GetUp()*-10

	self.DashCHECK = 0
	self.CannonShot1 = 0

	self.NextVecChange2 = CurTime()+0.02
	self.DashD = CurTime()+0.03

	
	self.NextMoveS = 0


end
 


function ENT:OnSpawn()
	
	timer.Create("jp"..tostring(self),0.01,10,function() 	
		if IsValid(self) then
			self:SetVelocity(self:GetUp()*100+ self:GetForward()*350 )
		end
	end)

	self:Jump(40)

end



function ENT:OnMeleeAttack(enemy)
	if self.CanAttack == false then return end

	if self:GetForward():Dot((self:GetEnemy():GetPos() - self:GetPos()):GetNormalized()) > math.cos(math.rad(30)) then 
		if math.random(1,10) < 9 then
			self:PlaySequenceAndMove("Attack 1", 1,self.FaceEnemy)	 
		else
			self:PlaySequence("Attack 2", 1,self.FaceEnemy)	 
		end

	end

end




function ENT:CalculateCurve(startPos, endPos, projVel)
	-- Oknoutyoun: https://gamedev.stackexchange.com/questions/53552/how-can-i-find-a-projectiles-launch-angle
	-- Negar: https://wikimedia.org/api/rest_v1/media/math/render/svg/4db61cb4c3140b763d9480e51f90050967288397
	local result = Vector(endPos.x - startPos.x, endPos.y - startPos.y, 0) -- Verchnagan deghe
	local pos_x = result:Length()
	local pos_y = endPos.z - startPos.z
	local grav = physenv.GetGravity():Length()
	local sqrtcalc1 = (projVel * projVel * projVel * projVel)
	local sqrtcalc2 = grav * ((grav * (pos_x * pos_x)) + (2 * pos_y * (projVel * projVel)))
	local calcsum = sqrtcalc1 - sqrtcalc2 -- Yergou tevere aveltsour
	if calcsum < 0 then -- Yete teve nevas e, ooremen sharnage
		calcsum = math.abs(calcsum)
	end
	local angsqrt =  math.sqrt(calcsum)
	local angpos = math.atan(((projVel * projVel) + angsqrt) / (grav * pos_x))
	local angneg = math.atan(((projVel * projVel) - angsqrt) / (grav * pos_x))
	local pitch = 1
	if angpos > angneg then
		pitch = angneg -- Yete asiga angpos enes ne, aveli veregele
	else
		pitch = angpos
	end
	result.z = math.tan(pitch) * pos_x
	return result:GetNormal() * projVel

end

 
 
 

function ENT:OnRangeAttack(enemy)
	 

end
 
 

function ENT:EatableENTSizeChecker(EatAble)
	if IsValid(EatAble) then
		self.enemy_BoxMin, self.enemy_BoxMax = EatAble:OBBMins(), EatAble:OBBMaxs()				
		self.enemy_SizeX = (math.abs(self.enemy_BoxMin.x)+math.abs(self.enemy_BoxMax.x))
		self.enemy_SizeY = (math.abs(self.enemy_BoxMin.y)+math.abs(self.enemy_BoxMax.y))
		self.enemy_SizeZ = (math.abs(self.enemy_BoxMin.z)+math.abs(self.enemy_BoxMax.z))	 

		return self.enemy_SizeZ
	end
end


 


function ENT:OnDeath(dmg, hitgroup)  

	/*
	self.TargetCrab = ents.Create("prop_physics")
	self.TargetCrab:SetAngles(self:GetAngles())
	self.TargetCrab:SetModel(self:GetModel())
	self.TargetCrab:SetPos(self:GetPos()+self:OBBCenter())
	self.TargetCrab:SetModelScale(self:GetModelScale())
	self.TargetCrab:Spawn()

 
	ParticleEffect("DRG_POPP3_MECHAWORM_SEG_EXP", self.TargetCrab:GetPos(), self:GetAngles(), nil)
	ParticleEffectAttach("DRG_POPP3_MECHAWORM_SEG_fall", PATTACH_POINT_FOLLOW, self.TargetCrab, 0)

	self.TargetCrabs = {}
	for M=1,5 do
		self.TargetCrabs[M] = ents.Create("prop_physics")
		self.TargetCrabs[M]:SetAngles(self:GetAngles())
		self.TargetCrabs[M]:SetModel("models/popp3_wormbig_segment5.mdl")
		self.TargetCrabs[M]:SetPos( self.Segments[M]:GetPos())
		self.TargetCrabs[M]:SetModelScale(self:GetModelScale())
		self.TargetCrabs[M]:Spawn()
		self.TargetCrabs[M]:SetCollisionGroup(COLLISION_GROUP_DISSOLVING)
		local curtseg = self.TargetCrabs[M]
		ParticleEffectAttach("DRG_POPP3_MECHAWORM_SEG_fall", PATTACH_POINT_FOLLOW, self.TargetCrabs[M], 0)
		ParticleEffect("DRG_POPP3_MECHAWORM_SEG_EXP", self.TargetCrabs[M]:GetPos(), self:GetAngles(), nil)

		local physs = curtseg:GetPhysicsObject()
		if IsValid(physs) then
			physs:Wake()
			physs:EnableGravity(true)
			physs:SetMass(100000)
			//physs:SetInertia(Vector(5500, math.random(-500, 500), 1000))
		end
		SafeRemoveEntityDelayed(self.TargetCrabs[M], 10)

		physs:SetVelocity(self:GetForward()*self:GetVelocity():Length()/15 + self:GetUp()*500)
	end

	local phys = self.TargetCrab:GetPhysicsObject()
	if IsValid(phys) then
		phys:Wake()
		phys:EnableGravity(true)
		phys:SetMass(100000)
		//phys:SetInertia(Vector(5500, math.random(-500, 500), 1000))
	end

	phys:SetVelocity(self:GetForward()*self:GetVelocity():Length()/12 + self:GetUp()*300)


	if GetConVarNumber("drgbase_remove_ragdolls") != -1 then
		SafeRemoveEntityDelayed(self.TargetCrab, GetConVarNumber("drgbase_remove_ragdolls"))
	end

	if IsValid(self:GetCreator()) then
		self:GetCreator():DrG_AddUndo(self.TargetCrab, "NPC", "Undone "..self.PrintName)		 
	end

	local enemies = ents.FindInSphere( self:GetPos(), 300 )
	for M=1, #enemies do
		if self:IsHostile(enemies[M]) != false then
			enemies[M]:TakeDamage(40000, self)
		end	
	end	

	self:EmitSound("KOLMODS_PROJ_IMPACT/exp_tank.wav", 100, 140, 1)
 

	self:CustomOnDeathOrRemove()
	*/


end


function ENT:CustomOnDeathOrRemove()
	
	self:StopSound( "OnSpawn" )
	self:StopSound( "IdleLOOP" )
	self:StopSound( "Sink" )
	self:StopSound( "Dmg" )
	self:StopSound( "Preatt" )
	self:StopSound( "Charge1" )
	self:StopSound( "TsunamiBLAST" )
	self:StopSound( "ChargeTsunami" )
 
	 
end
 


	
function ENT:OnRemove()
	self:CustomOnDeathOrRemove()
	 
end
	
 
 


function ENT:SegmentsLogic()
	for S=2, #self.Segments do
		if(IsValid(self.Segments[S])&&IsValid(self.Segments[S-1])) then		
			
			//print(self:GetVelocity():Length())

			if S == 2 then

				if self:GetVelocity():Length()<1000 then
					//self.Segments[S]:SetColor(Color(255,1,1))

					TEMP_SEGDIST = (self.SegmentDistance+15) *self:GetModelScale()
				elseif self:GetVelocity():Length()>1000 and self:GetVelocity():Length()<1300  then
					//self.Segments[S]:SetColor(Color(1,1,255))

					TEMP_SEGDIST = (self.SegmentDistance+10) *self:GetModelScale()

		 
				end

			else
				TEMP_SEGDIST = (self.SegmentDistance+1	)*self:GetModelScale()
			end

			if(IsValid(self.Segments[S])&&self.Segments[S]!=NULL&&IsValid(self.Segments[S-1])&&self.Segments[S-1]!=NULL) then
				local TEMP_SegDiff = self.Segments[S-1]:GetPos()-self.Segments[S]:GetPos()
				
				if(IsValid(self.Segments[S+1])) then
					self.Segments[S]:SetAngles((self.Segments[S-1]:GetPos()-self.Segments[S+1]:GetPos()):Angle())
				else
					self.Segments[S]:SetAngles(TEMP_SegDiff:Angle())
				end

				self.Segments[S]:SetModelScale(self:GetModelScale())
			 
			 

				if((TEMP_SegDiff):Length()>TEMP_SEGDIST) then
					if self:IsMoving() then
						self.Segments[S]:ResetSequence("Move")
					else
						self.Segments[S]:ResetSequence("Idle")
					end

					//if S != 2 then
						self.Segments[S]:SetPos(self.Segments[S-1]:GetPos()-(TEMP_SegDiff:GetNormalized()*TEMP_SEGDIST))
					//else
					//	self.Segments[S]:SetPos(self:GetBonePosition(self:DrG_SearchBone("spine.005"))-self:GetUp()*190+ self:GetForward()*-40 -(TEMP_SegDiff:GetNormalized()*TEMP_SEGDIST))
					//end
				end
			end
		end
	end
end


 


function ENT:FlyCOMBATAI()
	 
	if CurTime()>self.DashD and self:GetVelocity():Length()>300 then
		self.DashD = CurTime()+0.03

		local enemies = ents.FindInSphere( self:GetPos(), 500 )
		for M=1, #enemies do
			if self:IsHostile(enemies[M]) != false then
				enemies[M]:TakeDamage(3000, self)
				if enemies[M]:IsNextBot() then
					enemies[M]:Jump(350)
				end
				ParticleEffect("DRG_POPP3_MECHAWORM_CONTACT", enemies[M]:GetPos()+enemies[M]:OBBCenter(), self:GetAngles(), nil)
			end	
		end	


 	
	end



	if IsValid(self:GetEnemy()) then
		if self:GetEnemy():GetPos().z > self:GetPos().z+300 then
			if CurTime()>self.NextVecChange then
				self.NextVecChange = CurTime()+0.1
				self.flyvelvec =  self:GetUp()*600
			end
		end
	end
 

	if GetConVarNumber("ai_disabled") == 0 then
 
		if self:IsStuck() then
			self:ClearStuck()
			self.DashCHECK = CurTime()+1
					
			timer.Create("JumpDash"..tostring(self),0.01,12,function()
				if IsValid(self) then
					self:Jump(140)
					self:SetVelocity(VectorRand()*31000)
				end
			end)	
		end
	 

		if GetConVarNumber("ai_disabled") == 0 then
				
			if self:IsOnGround() then		 
				self:Jump(1000)
				self.loco:SetGravity(10)
				self:SetVelocity(self:GetUp()*2500)
			else
			 
				local trd = util.TraceLine( {
					start = self:GetPos(),
					endpos = self:GetPos()+(self:GetUp()*math.random(-3100, -600)),
					ignoreworld = false,
					filter = self
				} )

				if !trd.HitWorld then 
				 
					if CurTime()>self.NextVecChange2 then
						self.NextVecChange2 = CurTime()+0.02
				 
						self.flyvelvec = self.flyvelvec+self:GetUp()*math.random(-800, -100)
					end
				end
			
				if IsValid(self:GetEnemy()) then
					if self.EnemyDist<6000 then
						if CurTime()>self.NextVecChange then
					 
							self.NextVecChange = CurTime()+2
		

							local flyvecs = math.random(11, 13)
							if flyvecs == 1 then
								self.flyvelvec1 = self:GetForward()*-1200 +self:GetUp()*math.random(200, 500)
							elseif flyvecs == 2 then
								self.flyvelvec1 = self:GetRight()*-1200 +self:GetUp()*math.random(200, 500)
							else  
								self.flyvelvec1 = self:GetRight()*1200 +self:GetUp()*math.random(200, 500)
								
							end
						 
						end
					
							
					 
					end
				end

					self:SetVelocity(self.flyvelvec)

				end
			else
		
		end
	end
	 
end

 
function ENT:CustomThink()

	if IsValid(self) then
		self:RemoveAllDecals()
	end


		 
	if CurTime()>self.DashD then //and self:GetVelocity():Length()>10 then
		self.DashD = CurTime()+0.03


		if self:GetNW2Int("HUNGRYWORM_LVL")> self.HUNGLVL and self:GetNW2Int("HUNGRYWORM_LVL")<self.SEGLIMI then
			self.HUNGLVL = self:GetNW2Int("HUNGRYWORM_LVL")
			self:SetMaxHealth(self:GetMaxHealth()+5000)

		 
	 
			self:EmitSound("hungryworm/newseg.wav", 150, 100, 1) 

			local TEMP_ENT = self:TobyTrain_ADD_Carriage(5+self.HUNGLVL, "models/googoogaga_worm_seg.mdl", self:GetPos()-(self:GetForward()*120)+ (self:GetUp()*-10), self:GetAngles(),self,155)
			table.insert(self.Segments,TEMP_ENT)
			self:DeleteOnRemove(TEMP_ENT)
	
			constraint.NoCollide(TEMP_PREVSEGMENT,TEMP_ENT)
			TEMP_PREVSEGMENT = TEMP_ENT
	
			constraint.NoCollide(TEMP_PREVSEGMENT,TEMP_ENT)


		end



		local enemies = ents.FindInSphere( self:GetPos(), 200 )
		for M=1, #enemies do
			if self:IsHostile(enemies[M]) != false then
				enemies[M]:TakeDamage(0, self)
	 
				if enemies[M]:IsNextBot() then
					local killedent = enemies[M]

					function killedent:OnFatalDamage(dmg, hitgroup)
						killedent.RagdollOnDeath = false

						local deathPos, deathModel = killedent:GetPos(), killedent:GetModel()

						for _, rag in ipairs(ents.FindInSphere(deathPos, 128)) do
 
      						if IsValid(rag) and rag:GetClass() == "prop_ragdoll" and rag:GetModel() == deathModel then
       							rag:Remove()
      						end
    					end

						local atk = dmg:GetAttacker()
						dmg:GetAttacker():SetNW2Int("HUNGRYWORM_LVL", dmg:GetAttacker():GetNW2Int("HUNGRYWORM_LVL")+1 )	 
					end

				end
				
 

				 

				//ParticleEffect("DRG_POPP3_MECHAWORM_CONTACT", enemies[M]:GetPos()+enemies[M]:OBBCenter(), self:GetAngles(), nil)
			end	
		end	


 	
	end


	if CurTime()>self.NextMoveS and self:GetVelocity():Length()>40 then
		self.NextMoveS = CurTime()+0.5

		self:EmitSound("hungryworm/move.wav", 105, 100, .3)

	end



	
	if IsValid(self) then
		self.ExtraGunModel1:SetModelScale(self:GetModelScale())
	end

 
		self.IdleAnimation = ACT_IDLE_RELAXED
		self.JumpAnimation = ACT_IDLE_RELAXED
		self.loco:SetGravity(1000)

		//self.ExtraGunModel1:SetNoDraw(false)
		for S=2, #self.Segments do
		//	self.Segments[S]:SetNoDraw(true)
		end
 
		self.IdleAnimation = ACT_IDLE
		self.JumpAnimation = ACT_IDLE
	//	self.loco:SetGravity(10)
		self:SegmentsLogic()
		//self:FlyCOMBATAI()


		//self.ExtraGunModel1:SetNoDraw(true)
		for S=2, #self.Segments do
		//	self.Segments[S]:SetNoDraw(false)
		end		
		
 


 

	 

	if IsValid(self) then
		if GetConVarNumber("ai_disabled") != 0 then
			self.loco:SetGravity(1000)
		end

		if IsValid(self:GetEnemy()) then
			self.EnemyPos = self:GetEnemy()
			self.EnemyDist = self:GetPos():Distance(self:GetEnemy():GetPos())
		else
			self.NextFLIGHTM = CurTime()+3
			self.FlightM = false
		end
	end	

	
 
	


	if CurTime()>self.NextDoorCheck and GetConVarNumber("ai_disabled") == 0 then
		self.NextDoorCheck = CurTime()+0.2

		for k,v in pairs(ents.FindInSphere( self:GetPos()+self:GetForward()*100, 55)) do
 
			if IsValid(v) then			 
				if v:GetClass() == "prop_door_rotating" then 
					v:SetNotSolid(true)
					v:Fire("open") 
				end
				if v:GetClass() == "func_door_rotating" then 
					v:SetNotSolid(true)
					v:Fire("open") 
				end
				if v:GetClass() == "func_door" then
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
	//	ent:StripWeapons()
	 	ent:SetNoDraw(true)

		self:SetIgnored(ent, true)

		/**/

		self.cent = ents.Create("prop_physics")
		self.cent:SetModel("models/dav0r/camera.mdl")
		self.cent:SetPos( self:GetAttachment(self:LookupAttachment("JumpScare")).Pos   ) //+ self:GetUp()*10+ self:GetRight()*-10 )
		self.cent:SetRenderMode(1)
		self.cent:Fire("SetParentAttachment","JumpScare")
		self.cent:SetColor(Color(255, 255, 255, 0))
		self.cent:DrawShadow(false)
		self.cent:SetMoveType( MOVETYPE_NONE )
		self.cent:SetParent(self)

	 

		if !IsValid(self.cent) then return end
		ent:SetViewEntity(self.cent)

	end
end



function ENT:CreateNeurogasMist(pos)

end


function ENT:HandleAnimEvent(a,b,c,d,e)
	//print(e) 

  	if e == "Step" then
	   if IsValid(self) then
		   self:EmitSound("KOLMODS_STEPS/CursedAlphabet/foot_0"..math.random(1,2)..".wav", 90, 160, 1)
		
	   end	

   elseif e == "Preatt" then
 
	elseif e == "Start" then
		self.FWD = 0

		timer.Create("JumpDash"..tostring(self),0.01,5,function()
			if IsValid(self) then
				self.FWD = self.FWD+350
				if self.FWD>2600 then
					self.FWD = 0
				end

			 	local enemies = ents.FindInSphere( self:GetPos()+self:GetForward()*self.FWD, 500 )
				for M=1, #enemies do
					if self:IsHostile(enemies[M]) != false then	
						enemies[M]:TakeDamage(2500, self)
					end 
				end	
			end
		end)	


		if !IsValid(self.WeaponTrail) then
			self.WeaponTrail = ents.Create("info_particle_system")
			self.WeaponTrail:SetKeyValue("effect_name","DRG_POPP3_MECHAWORM_FIREBRETHE")
			self.WeaponTrail:SetPos(self:GetPos())
			self.WeaponTrail:Fire("SetParentAttachment","Mouth")
			self.WeaponTrail:SetAngles(self:GetAngles())
			self.WeaponTrail:SetParent(self)
			self.WeaponTrail:Spawn()
			self.WeaponTrail:Activate()
			self.WeaponTrail:Fire("Start","",0)	
		end

	elseif e == "EN" then		
		if IsValid(self.WeaponTrail) then
			self.WeaponTrail:Fire("Kill","",0)	
		end
		timer.Remove("JumpDash"..tostring(self))

	elseif e == "SMelee" then
 		self:Attack({
			   damage = math.huge,
			   type = DMG_SLASH,
			   range=320*self:GetModelScale(),
			   push=true,
			   force = Vector(360, 0, 80) 
		   }, function(self, hit) 
			   if (#hit > 0) then

					for M=1,#hit do
						if hit[M]:GetClass() == "prop_ragdoll" then
							self:SetNW2Int("HUNGRYWORM_LVL", self:GetNW2Int("HUNGRYWORM_LVL")+1)
							hit[M]:Remove()
						end
					end


					self:EmitSound("hungryworm/eat.wav", 105, 100, 1)
			   else
				   self:EmitSound("npc/zombie/claw_miss"..math.random(1,2)..".wav", 100, 100, 1)
			   end
		   end)	

  	elseif e == "Melee" then
	   if IsValid(self) then
		
		   for k,v in pairs(ents.FindInSphere( self:GetPos(), 90)) do
			   if IsValid(v) then	
				   if v:GetClass() == "prop_door_rotating" then 
					   self:EmitSound("physics/wood/wood_furniture_break"..math.random(1,2)..".wav", 100, 100, 1)
					   v:Remove()
					   return
				   end
				   if v:GetClass() == "func_door_rotating" then 
					   self:EmitSound("physics/wood/wood_furniture_break"..math.random(1,2)..".wav", 100, 100, 1)
					   v:Remove()
					   return
				   end
				   if v:GetClass() == "func_door" then 		
					   self:EmitSound("physics/wood/wood_furniture_break"..math.random(1,2)..".wav", 100, 100, 1)
					   v:Remove()
					   return
				   end
			   end
		   end
 

		   self:Attack({
			   damage = 12200*self:GetModelScale(),
			   type = DMG_SLASH,
			   range=320*self:GetModelScale(),
			   push=true,
			   force = Vector(360, 0, 80) 
		   }, function(self, hit) 
			   if (#hit > 0) then

					self:EmitSound("hungryworm/eat.wav", 105, 100, 1)
			   else
				   self:EmitSound("npc/zombie/claw_miss"..math.random(1,2)..".wav", 100, 100, 1)
			   end
		   end)		
		   
	   end	
   end	

end




function ENT:EatableENTSizeChecker(EatAble)
	if IsValid(EatAble) then
		self.enemy_BoxMin, self.enemy_BoxMax = EatAble:OBBMins(), EatAble:OBBMaxs()				
		self.enemy_SizeX = (math.abs(self.enemy_BoxMin.x)+math.abs(self.enemy_BoxMax.x))
		self.enemy_SizeY = (math.abs(self.enemy_BoxMin.y)+math.abs(self.enemy_BoxMax.y))
		self.enemy_SizeZ = (math.abs(self.enemy_BoxMin.z)+math.abs(self.enemy_BoxMax.z))		 

		return self.enemy_SizeZ
	end
end
  
 


end

 