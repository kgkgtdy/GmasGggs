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

ENT.PrintName = "GOOGOOGAGA PLANE"  
ENT.Category = "GOO GOO GAGA"
ENT.Models = {"models/googoogaga_plane_.mdl"}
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
ENT.SpawnHealth = 1000000
ENT.WalkSpeed = 615
ENT.RunSpeed = 2155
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
 
-- Possession --ft
ENT.PossessionEnabled = true
ENT.PossessionMovement = POSSESSION_MOVE_1DIR
ENT.PossessionViews = {
	{
	  offset = Vector(0, 0, 0),
	  distance =  1650
	}
}
   
 
 

ENT.PossessionBinds = {
  [IN_ATTACK] = {{
    coroutine = true,
    onkeydown = function(self)
		self:PlaySequenceAndMove("Attack "..math.random(1, 12), 1,function(self,cycle) end)
    end
  }},
  [IN_ATTACK2] = {{
    coroutine = true,
    onkeydown = function(self)
		self:FlyAndBOMB()
    end
  }}, 
  [IN_JUMP] = {{
    coroutine = true,
    onkeydown = function(self)	
		self:Jump(450)
    end
  }}
}


if SERVER then

 
function ENT:OnLandOnGround()

	if CurTime() > self.WALKEF then
		self.WALKEF = CurTime()+1.1
		 
		self:EmitSound("googoogagab/chain_frost_impact"..math.random(1, 4)..".wav", 150, 60, 1)
		ParticleEffect("DRG_BIG_GOOGOO_LAND", self:GetPos(), self:GetAngles(), nil)
		local enemies = ents.FindInSphere( self:GetPos(), 300 )
		for M=1, #enemies do 
			if self:IsHostile(enemies[M]) != false then
				if enemies[M]:IsNPC() or enemies[M]:IsNextBot() then 
					enemies[M]:TakeDamage(55555)
				end
			end
		end


	end

end  

  
function ENT:OnTakeDamage(dmginfo,hitgroup ) 

	if (dmginfo:GetDamageType() == 67108865 or dmginfo:GetDamageType() ==  67108864) then 
		return 0 
	end

	if dmginfo:GetAttacker():IsPlayer() then
		dmginfo:ScaleDamage(10)
	end
 


end
 

 
function ENT:OnFatalDamage()
 
end




function ENT:FlyAndBOMB()
	timer.Create("HeliFLY"..tostring(self),0.1,100,function() 		 
		if IsValid(self) then
			self:Jump(100)
			self.loco:SetVelocity( self:GetUp()*1950+ self:GetForward()*2600)
		end
	end)
	self:EmitSound("bombcroc/ES_Aircraft, Dive, Pass By - Epidemic Sound.wav", 150, 100, 1)


	timer.Simple(.6, function()
		if IsValid(self) then
			
			timer.Create("HeliFLY"..tostring(self),0.1,20,function() 		 
				if IsValid(self) then
					if CurTime()>self.NextBOMB then
						self.NextBOMB = CurTime()+0.14

						for M=1,2 do
							self.mmPROJ = ents.Create("obj_bombergog_bomb")	
							if self:IsPossessed() then
								self.mmPROJ:SetAngles(self:GetPossessor():GetAimVector():Angle()) 
							end
							if !self:IsPossessed() and self.EnemyPos != nil and IsValid(self.EnemyPos) then
								self.mmPROJ:SetAngles((self.EnemyPos:GetPos() - self.mmPROJ:GetPos()):Angle()) 
							end
							self.mmPROJ:SetPos(self:GetAttachment(self:LookupAttachment("WING 1")).Pos   )  
						
							self.mmPROJ:SetOwner(self)
							self.mmPROJ:Spawn()
							self.mmPROJ:Activate()
							self.mmPROJ:SetPhysicsAttacker(self)
			 
							local phys = self.mmPROJ:GetPhysicsObject()
							if IsValid(phys) then
								phys:Wake()
								phys:EnableGravity(true)
								phys:SetMass(32000)
			
								if M == 1 then
									self.mmPROJ:SetVelocity( self:GetForward()*math.random(100, 600)+self:GetRight()*math.random(100, 600) )  
								elseif M == 2 then
									self.mmPROJ:SetVelocity( self:GetForward()*math.random(-100, -600)+self:GetRight()*math.random(100, 600) )  
								elseif M == 3 then
									self.mmPROJ:SetVelocity( self:GetForward()*math.random(100, 600)+self:GetRight()*math.random(-100, -600) )  
								elseif M == 4 then
									self.mmPROJ:SetVelocity( self:GetForward()*math.random(-100, -600)+self:GetRight()*math.random(-100, -600) )  
								end

							end
						end
				 			
					end

					self:Jump(100)
					self.loco:SetVelocity(self:GetForward()*3000+ self:GetUp()*50)
				end
			end)
		end
	end)
 
end


function ENT:CustomInitialize()
  
	self.IDLELOOPSOUNDID = self.PrintName.."ricerumss_ILOOP"
 
	sound.Add( {
		name = self.IDLELOOPSOUNDID,
		channel = CHAN_STATIC,
		volume = 0.6,
		level = 150,
		pitch = 100,
		sound = {
			"googootank/tank.wav"
		}
	})
	self.NextBOMB = CurTime()+0.8
	self:EmitSound( self.IDLELOOPSOUNDID )

	self.NextSTEP = 0
 
	self.PainSound = true 	  
	self.CanAttack = true
 
 
	self.CanTransform = false
	
	timer.Simple(1.5, function()
		if IsValid(self) then
			self.CanTransform = true
		end
	end)

	// Rel
	self:SetDefaultRelationship(D_HT)
 
	// Attacks
	self:SetAttack("Bite 1", true)	
	
	self.NextPOOP = 0
	self.NextKisbCHECKD = CurTime()+0.2
	self.NextVictoryD = CurTime()+1

	self.NextDoorCheck = CurTime()+0.2
	self.DashD = CurTime()+0.03
	self.WALKEF = CurTime()+0.5
 

	self.NextKisbCHECKD = CurTime()+0.2


 
	 

end
 


function ENT:SpawnMarchingDuck(pos)

end




function ENT:OnMeleeAttack(enemy)
	if self.CanAttack == false then return end

	if self:GetForward():Dot((self:GetEnemy():GetPos() - self:GetPos()):GetNormalized()) > math.cos(math.rad(30)) then 
 
 
			if math.random(1,3) != 1 then
				if math.random(1,5) != 1 then
					self:PlaySequenceAndMove("Attack "..math.random(1,4), 1,self.FaceEnemy)
				else
					if math.random(1, 15) == 1 then
						self:FlyAndBOMB()
					end
				end
			else
				if self.CanUseJumpScare != false and self:EatableENTSizeChecker(self.EnemyPos)<self:EatableENTSizeChecker(self) then
					self.CanUseJumpScare = false
					self:PlaySequenceAndMove("JumpScare", 1,self.FaceEnemy)	
					timer.Simple(15, function()
						if IsValid(self) then
							self.CanUseJumpScare = true
						end
					end)
				end
			end
	 
	end

end




function ENT:OnRangeAttack(enemy)
	if self.CanAttack == false then return end
	if self:GetForward():Dot((self:GetEnemy():GetPos() - self:GetPos()):GetNormalized()) > math.cos(math.rad(30)) then 
 
	if CurTime()>self.NextPOOP then
		self.WALKEF = CurTime()+0
		self.NextPOOP = CurTime()+30 
		self:FlyAndBOMB()
		timer.Create("JumpDash"..tostring(self),0.01,12,function()
			if IsValid(self) and IsValid(self:GetEnemy()) then
				self:Jump(2640)
				self:SetVelocity( self:CalculateCurve(self:GetPos(), self:GetEnemy():GetPos()+self:GetUp()*200, 2800) )
			end
		end)		
			  
		ParticleEffectAttach("DRG_POPPF_SLOTHANGLE_LEAP",PATTACH_POINT_FOLLOW, self, 0)

	end
	end


end




function ENT:OnDeath(dmg, hitgroup)  

 
	self:CustomOnDeathOrRemove()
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
 
	self:StopSound( "SONICTAPES_IDLELOOPBTREE11" )
	self:StopSound( "SONIC_TAPES_SKILL" )
	if IsValid(self.Sky) then
		self.Sky:Remove()
	end
	if IsValid(self.Fog) then
		self.Fog:Remove()
	end

	for M=1,6 do
		self:StopSound( self.IDLELOOPSOUNDID )
	end
	

end
 


	
function ENT:OnRemove()
	self:CustomOnDeathOrRemove()
	 
end
	




function ENT:CustomThink()

	if IsValid(self) then
		self:RemoveAllDecals()
	end
 

	 
	if CurTime()>self.NextKisbCHECKD then
		self.NextKisbCHECKD = CurTime()+0.2

			local pls = player.GetAll()
			for M=1,#pls do
				if pls[M]:GetPos():Distance(self:GetPos())<2500 and pls[M]:Visible(self) != false and pls[M]:GetEyeTrace().Entity == self then
					if pls[M]:DrG_ButtonDown(KEY_B) then
						if CurTime()>self.NextVictoryD then
							self:CallInCoroutine(function(self,delay)
								if delay > 0.3 then return end

							 
								self:PlaySequenceAndMove("Jumpscare", 1,self.FaceEnemy)	
								 

								self.NextVictoryD = CurTime()+1
							end)
						end
					end
				end
				
			end
		end
 
	if IsValid(self) and IsValid(self:GetEnemy()) then
		self.EnemyPos = self:GetEnemy()
		self.EnemyDist = self:GetPos():Distance(self:GetEnemy():GetPos())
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
		self.cent:SetPos( self:GetAttachment(self:LookupAttachment("Jumpscare")).Pos   ) //+ self:GetUp()*10+ self:GetRight()*-10 )
		self.cent:SetRenderMode(1)
		self.cent:Fire("SetParentAttachment","Jumpscare")
		self.cent:SetColor(Color(255, 255, 255, 0))
		self.cent:DrawShadow(false)
		self.cent:SetMoveType( MOVETYPE_NONE )
		self.cent:SetParent(self)

	 

		if !IsValid(self.cent) then return end
		ent:SetViewEntity(self.cent)

	end
end

 


function ENT:LightsOFFSKBTDJUPGR()


	if !IsValid(self.Sky) then	
		self.Sky = ents.Create("edit_sky")
		self.Sky:SetPos(self:GetPos())

		self.Sky:SetTopColor( Vector(0,0, 0) )
		self.Sky:SetBottomColor( Vector(0,0,0) )
		self.Sky:SetDuskColor( Vector(0,0, 0)  )
		self.Sky:SetSunSize(0)
		self.Sky:SetStarTexture( "skybox/starfield" )
		self.Sky:SetNoDraw(true)
		self.Sky:Spawn()	
	else
		self.Sky:Remove()
	end

	if !IsValid(self.Fog) then	
		self.Fog = ents.Create("edit_fog") 
		self.Fog:SetPos(self:GetPos() )
		self.Fog:SetFogStart( 0.0 )
		self.Fog:SetFogEnd( 30 )
		self.Fog:SetDensity( 0.95 )
		self.Fog:SetNoDraw(true)

		self.Fog:SetFogColor( Vector( 0.00, 0.00, 0.00)  ) 
		self.Fog:Spawn()		
		self.Fog:Activate()
	else
		self.Fog:Remove()
	end


	if IsValid(ents.FindByClass( "light_environment" )[1]) then
		ents.FindByClass( "light_environment" )[1]:Fire( "FadeToPattern", 'Z' )
	end
end





function ENT:HandleAnimEvent(a,b,c,d,e)
	//	 print(e)
   
	if e == "Step" then
	 	if IsValid(self) then
			if CurTime()>self.NextSTEP then
				self.NextSTEP = CurTime()+3
				self:EmitSound("bombcroc/f-106-fly-by-98385.wav", 100, 90, 0.5)
			end


		end

	 

	elseif e == "screamerstart" then
		if IsValid(self) then
			if !IsValid(self.WeaponTrail28) then
				self.WeaponTrail28 = ents.Create("info_particle_system")
				self.WeaponTrail28:SetKeyValue("effect_name","DRG_SAXOPHONSAUR_JUMPSCARE")
				self.WeaponTrail28:SetPos(self:GetPos()+self:OBBCenter())
				self.WeaponTrail28:Fire("SetParentAttachment","Sax")
				self.WeaponTrail28:SetAngles(self:GetAngles())
				self.WeaponTrail28:SetParent(self)
				self.WeaponTrail28:Spawn()
				self.WeaponTrail28:Activate()
				self.WeaponTrail28:Fire("Start","",0)	
			end

			self:EmitSound("slothangle/jumpscare.wav", 150, 100, 1)
		 
			if IsValid(self:GetClosestEnemy()) then
				self.TargetTOScream = self:GetClosestEnemy()
				
				if self:GetPos():Distance(self.TargetTOScream:GetPos())>5600 then
					self.TargetTOScream = nil
				end

				local function FixPLAYER(ent)
					timer.Simple(10, function()
						if IsValid(ent) then
							if ent:IsPlayer() then
								
								ent:SetViewEntity(nil)
								ent:Freeze(false)
							end
		
							ent:SetNoDraw(false)
						end
					end)
				end
	
				FixPLAYER(self.TargetTOScream)
	
				if IsValid(self.TargetTOScream) and self:GetPos():Distance(self.TargetTOScream:GetPos())<5600 and self.TargetTOScream:GetNoDraw() != true then
					
					if self.TargetTOScream:IsPlayer() then
						self:FreezePlayer(self.TargetTOScream)
					end
					
					timer.Create("SCREAMERAttack"..tostring(self),0.01,1000,function() 	
						if IsValid(self) then
							if IsValid(self.TargetCrab) then
								self.TargetCrab:SetPos(self:GetPos()+self:GetForward()*100)
							end
							if IsValid(self.TargetTOScream) and !self.TargetTOScream:IsPlayer() then
								self.TargetTOScream:SetEnemy(nil)
								self.TargetTOScream:SetPos(self.TargetTOScream:GetPos())
								self.TargetTOScream:SetAngles( (self:GetPos()-self.TargetTOScream:GetPos()):Angle() )
								self.TargetTOScream:TakeDamage(self.TargetTOScream:GetMaxHealth()*0.01, self)
							end
		
							local enemies = ents.FindInSphere( self:GetPos(), 600 )
							for M=1, #enemies do 
								if self:IsHostile(enemies[M]) != false then
									if enemies[M]:IsNPC() or enemies[M]:IsNextBot() then 
										if enemies[M]:IsNextBot() then
											enemies[M]:ClearPatrols()
											enemies[M]:SetEnemy(nil)
											 
										end
									end
								end	 
							end
						end
					end)

					
				end
			end
			

			self:SetNWBool("UNDEADTOILET_JUMPSCARE", true)
	 
		end
	
	
	elseif e == "screamerend" then
		if IsValid(self) then
			if IsValid(self.WeaponTrail28) then
				self.WeaponTrail28:Fire("Kill","",0)	
			end
			ParticleEffect( "DRG_SAXOPHONSAUR_JUMPSCARE_E", self:GetPos(), Angle( 0, 0, 0 ) )


			if IsValid(self.TargetTOScream) then
				if self.TargetTOScream:IsPlayer() then
					self.TargetTOScream:ScreenFade( SCREENFADE.OUT, Color( 5, 5, 5, 255 ), 0.4, 1.1 )
				end
			end



			timer.Simple(0.01, function()
				if IsValid(self) then

					timer.Simple(.05, function()
						if IsValid(self) then
							if IsValid(self.Sky) then
								self.Sky:Remove()
							end
							if IsValid(self.Fog) then
								self.Fog:Remove()
							end
						end
					end)

					if IsValid(self.TargetTOScream) then
						self.TargetTOScream:TakeDamage(25000, self)
						if self.TargetTOScream:IsPlayer() then
							self:SetIgnored(self.TargetTOScream, false)
							self.TargetTOScream:SetViewEntity(nil)
							self.TargetTOScream:Freeze(false)
						end

					end

					timer.Remove("SCREAMERAttack"..tostring(self))
					timer.Remove("Boost"..tostring(self))
			

					if IsValid(self.TargetCrab) then		 
						self.TargetCrab:Remove()
					end
					self:SetNWBool("UNDEADTOILET_JUMPSCARE", false)
				end
			end)
		end
	
 

		
	elseif e == "Melee" then
		   if IsValid(self) then
			   self.NextCrit = 0 
			
 

			   self:Attack({
				   damage = 55100*(self:GetModelScale()/2),
				   type = DMG_SLASH,
				   range=256*self:GetModelScale(),
				   push=true,
				   force = Vector(120, 0, 30) 
			   }, function(self, hit) 
				   if (#hit > 0) then	

					for M=1,#hit do
						if math.random(1, 1) == 1 then						
							hit[M]:TakeDamage(83000)
							ParticleEffect("DRG_POPPF_YARNABY_BITE", hit[M]:GetPos(), self:GetAngles(), nil)
						end
					end
		 

					   self:EmitSound("KOLMODS_MELEE/kick.wav", 95, 90, 1)
				   else
					   self:EmitSound("npc/zombie/claw_miss"..math.random(1,2)..".wav", 100, 100, 1)
				   end
			   end)
   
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

 
