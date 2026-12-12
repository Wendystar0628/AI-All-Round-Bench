import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Combinatorics.Additive.ErdosGinzburgZiv
import Mathlib.Tactic

open Finset

variable {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]

section
variable {J : Type*} [DecidableEq J]

private def alt (s : Finset ι) (u : Finset J) (A : J → ι → ZMod p) (c : J → ZMod p) :=
  ∑ t ∈ s.powerset, (-1 : ZMod p)^t.card * ∏ j ∈ u, ((∑ i ∈ t, A j i) + c j)

private lemma expand (s : Finset ι) (u : Finset J) (A : J → ι → ZMod p) (c : J → ZMod p) :
    alt s u A c = ∑ v ∈ u.powerset, alt s v A 0 * ∏ j ∈ u \ v, c j := by
  unfold alt
  simp only [prod_add,mul_sum,Pi.zero_apply,add_zero]
  simp_rw [sum_mul]
  rw [sum_comm]
  simp only [mul_assoc]

private lemma leading (s : Finset ι) (u : Finset J) (A : J → ι → ZMod p)
    (van : ∀ v ⊂ u, alt s v A 0 = 0) (c : J → ZMod p) :
    alt s u A c = alt s u A 0 := by
  rw [expand, sum_eq_single_of_mem u (mem_powerset.mpr (Subset.refl _))]
  · simp
  intro v hv ne
  rw [van v (Finset.ssubset_iff_subset_ne.mpr ⟨mem_powerset.mp hv,ne⟩),zero_mul]

private lemma vanish (s : Finset ι) (u : Finset J) (A : J → ι → ZMod p) (c : J → ZMod p)
    (h : u.card < s.card) : alt s u A c = 0 := by
  induction s using Finset.induction_on generalizing u c with
  | empty => simp at h
  | @insert i s hi ih =>
    rw [card_insert_of_notMem hi] at h
    have lead := leading s u A (fun v hv => ih v 0 (lt_of_lt_of_le (card_lt_card hv) (by omega)))
    unfold alt
    rw [sum_powerset_insert hi]
    change alt s u A c + _ = 0
    rw [lead,← lead (fun j => A j i+c j)]
    unfold alt
    rw [← sum_add_distrib]
    apply sum_eq_zero
    intro t ht
    have ne : i ∉ t := fun k => hi (mem_powerset.mp ht k)
    simp only [card_insert_of_notMem ne,pow_succ,sum_insert ne,add_assoc]
    simp_rw [add_left_comm (A _ i)]
    ring
end

private lemma delta (x : ZMod p) :
    (∏ a ∈ univ.erase (0:ZMod p), (x * (-a⁻¹) + 1)) = if x = 0 then 1 else 0 := by
  split
  next h => simp [h]
  next h => exact prod_eq_zero (mem_erase.mpr ⟨h,mem_univ x⟩) (by simp [h])

variable (f : ι → ZMod p × ZMod p)

private def wt (o : ℕ) (t : Finset ι) : ZMod p :=
  if p ∣ t.card + o ∧ ∑ i ∈ t, f i = 0 then (-1)^t.card else 0

private lemma CW (s : Finset ι) (h : 3*p-3 ≤ s.card) :
    (∑ t ∈ s.powerset, wt f 0 t) = (∑ t ∈ s.powerset, wt f 1 t) ∧
    (3*p-3 < s.card → ∀ o, ∑ t ∈ s.powerset, wt f o t = 0) := by
  let u := (univ : Finset (Fin 3)) ×ˢ (univ.erase (0:ZMod p))
  let a : Fin 3 → ι → ZMod p := ![fun _ => 1, fun i => (f i).1, fun i => (f i).2]
  let b (o : ℕ) : Fin 3 → ZMod p := ![o,0,0]
  let A (j : Fin 3 × ZMod p) (i : ι) := a j.1 i * (-j.2⁻¹)
  let c (o : ℕ) (j : Fin 3 × ZMod p) := b o j.1 * (-j.2⁻¹) + 1
  have card : u.card = 3*p-3 := by
    simp [u,card_erase_of_mem,ZMod.card,Nat.mul_sub]
  have eq (o) : (∑ t ∈ s.powerset, wt f o t) = alt s u A (c o) := by
    unfold alt
    apply sum_congr rfl
    intro t _
    unfold u A c
    rw [prod_product]
    simp only [← sum_mul, ← add_assoc, ← add_mul, delta]
    rw [Fin.prod_univ_three]
    simp [a,b,wt,Prod.ext_iff,← Nat.cast_add,ZMod.natCast_eq_zero_iff,ite_and,Prod.fst_sum,Prod.snd_sum]
    <;> split_ifs <;> simp_all
  have l := leading s u A (fun v hv => vanish s v A 0
    ((card_lt_card hv).trans_le (card.le.trans h)))
  rw [eq,eq,l,l (c 1)]
  exact ⟨rfl,fun h' o => (eq o).trans (vanish _ _ _ _ (by omega))⟩

private def hit (k : ℕ) (t : Finset ι) : ZMod p :=
  if t.card = k ∧ ∑ i ∈ t, f i = 0 then 1 else 0

private def cnt (k : ℕ) (s : Finset ι) := ∑ t ∈ s.powerset, hit f k t

private def Avoid (s : Finset ι) := ∀ t ⊆ s, t.card = p → ∑ i ∈ t, f i ≠ 0

private lemma cases4 {n : ℕ} (h : n < 4*p) (d : p ∣ n) :
    n = 0 ∨ n = p ∨ n = 2*p ∨ n = 3*p := by
  obtain ⟨k,rfl⟩ := d
  have l : k < 4 := by rw [mul_comm] at h; exact Nat.lt_of_mul_lt_mul_right h
  interval_cases k <;> omega

private lemma no3 {s : Finset ι} (av : Avoid f s) {t : Finset ι} (ht : t ⊆ s)
    (ct : t.card = 3*p) (st : ∑ i ∈ t, f i = 0) : False := by
  have hp := (Fact.out : p.Prime).two_le
  obtain ⟨u,hu,cu⟩ := exists_subset_card_eq (s := t) (show 3*p-1 ≤ t.card by omega)
  have e := (CW f u (by omega)).2 (by omega) 0
  rw [sum_eq_single_of_mem ∅ (by simp)] at e
  · simp [wt] at e
  intro v hv ne
  unfold wt
  apply if_neg
  rintro ⟨d,z⟩
  have vu := mem_powerset.mp hv
  have cv := card_le_card vu
  have vt := vu.trans hu
  rcases cases4 (p := p) (n := v.card) (by omega) d with k|k|k|k
  · exact ne (card_eq_zero.mp k)
  · exact av v (vt.trans ht) k z
  · apply av (t \ v) (sdiff_subset.trans ht) (by rw [card_sdiff_of_subset vt]; omega)
    have := sum_sdiff vt (f := f)
    simpa [z,st] using this
  · omega

private lemma count0 {s : Finset ι} (av : Avoid f s) (size : s.card < 4*p)
    (g : ℕ → ZMod p) :
    ∑ t ∈ s.powerset, wt f 0 t * g t.card = g 0 + cnt f (2*p) s * g (2*p) := by
  have hp := (Fact.out : p.Prime).two_le
  rw [show g 0 = ∑ t ∈ s.powerset, if t = ∅ then g 0 else 0 by simp,
    cnt,sum_mul,← sum_add_distrib]
  apply sum_congr rfl
  intro t ht
  have ts := mem_powerset.mp ht
  have ct := card_le_card ts
  by_cases emp : t = ∅
  · subst t; simp [wt,hit,show p ≠ 0 by omega]
  rw [if_neg emp, zero_add]
  by_cases a : t.card = 2*p ∧ ∑ i ∈ t, f i = 0
  · simp [wt,hit,a.1,a.2,pow_mul,show (2:ℕ)*p = p*2 by omega]
  rw [hit,if_neg a,zero_mul,wt,if_neg,zero_mul]
  rintro ⟨d,z⟩
  rcases cases4 (p := p) (n := t.card) (by omega) d with k|k|k|k
  · exact emp (card_eq_zero.mp k)
  · exact av t ts k z
  · exact a ⟨k,z⟩
  · exact no3 f av ts k z

private lemma count1 {s : Finset ι} (hp : 2 < p) (size : s.card = 4*p-3)
    (g : ℕ → ZMod p) :
    ∑ t ∈ s.powerset, wt f 1 t * g t.card =
      cnt f (p-1) s * g (p-1) - cnt f (2*p-1) s * g (2*p-1) +
        cnt f (3*p-1) s * g (3*p-1) := by
  simp only [cnt,sum_mul,← sum_sub_distrib,← sum_add_distrib]
  apply sum_congr rfl
  intro t ht
  have ct := card_le_card (mem_powerset.mp ht)
  have odd := (Fact.out : p.Prime).odd_of_ne_two (by omega)
  obtain ⟨k,hk⟩ := odd
  have l : (-1:ZMod p)^(p-1) = 1 := by rw [show p-1 = 2*k by omega,pow_mul]; simp
  have m : (-1:ZMod p)^(2*p-1) = -1 := by
    rw [show 2*p-1 = 2*(p-1)+1 by omega,pow_succ,pow_mul]; simp
  have n : (-1:ZMod p)^(3*p-1) = 1 := by
    rw [show 3*p-1 = 2*(p+k) by omega,pow_mul]; simp
  have e : p ∣ t.card + 1 ↔ t.card = p-1 ∨ t.card = 2*p-1 ∨ t.card = 3*p-1 := by
    constructor
    · intro d; have := cases4 (by omega : t.card + 1 < 4*p) d; omega
    rintro (h|h|h)
    · exact ⟨1,by omega⟩
    · exact ⟨2,by omega⟩
    · exact ⟨3,by omega⟩
  simp only [wt,e,hit]
  by_cases z : ∑ i ∈ t, f i = 0
  · by_cases a : t.card = p-1
    · simp [a,z,l, show p-1 ≠ 2*p-1 by omega,show p-1 ≠ 3*p-1 by omega]
    by_cases b : t.card = 2*p-1
    · simp [b,z,m,show 2*p-1 ≠ p-1 by omega,show 2*p-1 ≠ 3*p-1 by omega]
    by_cases c : t.card = 3*p-1
    · simp [c,z,n,show 3*p-1 ≠ p-1 by omega,show 3*p-1 ≠ 2*p-1 by omega]
    simp [a,b,c]
  simp [z]

private lemma minusOne {s : Finset ι} (av : Avoid f s) (l : 3*p-2 ≤ s.card)
    (r : s.card < 4*p) : cnt f (2*p) s = -1 := by
  have hp := (Fact.out : p.Prime).two_le
  have e := (CW f s (by omega)).2 (by omega) 0
  have h := count0 f av r (fun _ => 1)
  simp only [mul_one,e] at h
  exact eq_neg_of_add_eq_zero_right h.symm

private lemma partition {s : Finset ι} (av : Avoid f s) (size : s.card = 4*p-3) :
    cnt f (p-1) s = cnt f (3*p-1) s := by
  have hp := (Fact.out : p.Prime).two_le
  have left : ∑ a ∈ s.powerset, hit f (p-1) a * cnt f (2*p) (s \ a) =
      cnt f (p-1) s * (-1) := by
    conv_rhs => unfold cnt; rw [sum_mul]
    apply sum_congr rfl
    intro a ha
    unfold hit
    split
    next h =>
      rw [minusOne f (s := s \ a) (fun t ht => av t (ht.trans sdiff_subset))
        (by rw [card_sdiff_of_subset (mem_powerset.mp ha)]; omega)
        (by rw [card_sdiff_of_subset (mem_powerset.mp ha)]; omega)]
    simp
  have right : ∑ b ∈ s.powerset, hit f (3*p-1) b * cnt f (2*p) b =
      cnt f (3*p-1) s * (-1) := by
    conv_rhs => unfold cnt; rw [sum_mul]
    apply sum_congr rfl
    intro b hb
    unfold hit
    split
    next h =>
      rw [minusOne f (s := b) (fun t ht => av t (ht.trans (mem_powerset.mp hb)))
        (by omega) (by omega)]
    simp
  apply mul_right_cancel₀ (show (-1 : ZMod p) ≠ 0 by simp)
  rw [← left,← right]
  simp only [cnt,mul_sum]
  rw [sum_sigma',sum_sigma']
  refine sum_bij' (fun z _ => ⟨z.1 ∪ z.2,z.2⟩) (fun z _ => ⟨z.1 \ z.2,z.2⟩) ?_ ?_ ?_ ?_ ?_
  · rintro ⟨a,u⟩ h
    simp only [mem_sigma,mem_powerset,subset_sdiff] at h ⊢
    exact ⟨union_subset h.1 h.2.1, subset_union_right⟩
  · rintro ⟨b,u⟩ h
    simp only [mem_sigma,mem_powerset,subset_sdiff] at h ⊢
    exact ⟨sdiff_subset.trans h.1,h.2.trans h.1,disjoint_sdiff⟩
  · rintro ⟨a,u⟩ h
    simp only [mem_sigma,mem_powerset,subset_sdiff] at h
    simp [union_sdiff_cancel_right h.2.2.symm]
  · rintro ⟨b,u⟩ h
    simp only [mem_sigma,mem_powerset] at h
    simp [sdiff_union_of_subset h.2]
  · rintro ⟨a,u⟩ h
    simp only [mem_sigma,mem_powerset,subset_sdiff] at h
    change hit f _ a * hit f _ u = hit f _ (a ∪ u) * hit f _ u
    by_cases k : u.card = 2*p ∧ ∑ i ∈ u, f i = 0
    · simp only [hit,card_union_of_disjoint h.2.2.symm,sum_union h.2.2.symm,
        k.1,k.2,add_zero,show a.card+2*p=3*p-1 ↔ a.card=p-1 by omega]
    simp [hit,k]

private lemma weighted (s : Finset ι) (g : Finset ι → ZMod p) :
    ∑ t ∈ s.powerset, g t * ((s.card - t.card).choose p : ZMod p) =
    ∑ u ∈ powersetCard p s, ∑ t ∈ (s \ u).powerset, g t := by
  have aux (u : Finset ι) :
      ∑ t ∈ (s \ u).powerset, g t =
      ∑ t ∈ s.powerset, if Disjoint t u then g t else 0 := by
    rw [← sum_filter]
    apply sum_congr _ (fun _ _ => rfl)
    ext t; simp [subset_sdiff]
  simp_rw [aux]
  rw [sum_comm (s := powersetCard p s)]
  apply sum_congr rfl
  intro t ht
  rw [← sum_filter, show (powersetCard p s).filter (Disjoint t) = powersetCard p (s \ t) by
    ext u; simp [mem_powersetCard,subset_sdiff,disjoint_comm, and_assoc,and_left_comm,and_comm]]
  rw [sum_const,nsmul_eq_mul,card_powersetCard,card_sdiff_of_subset (mem_powerset.mp ht),mul_comm]

private lemma luc (m : ℕ) : ((m.choose p : ℕ) : ZMod p) = ↑(m / p) := by
  have e := (ZMod.natCast_eq_natCast_iff _ _ _).mpr
    (Choose.choose_modEq_choose_mod_mul_choose_div_nat (n := m) (k := p) (p := p))
  simpa [Nat.div_self (Fact.out : p.Prime).pos] using e

set_option maxHeartbeats 800000 in
private lemma primeCase (s : Finset ι) (size : s.card = 4*p-3) :
    ∃ t ⊆ s, t.card = p ∧ ∑ i ∈ t, f i = 0 := by
  have hp := (Fact.out : p.Prime).two_le
  by_cases h : p = 2
  · subst p
    obtain ⟨x,hx,y,hy,ne,e⟩ := exists_ne_map_eq_of_card_lt_of_maps_to
      (s := s) (t := univ) (f := f) (by simp [Fintype.card_prod,ZMod.card,size]) (by simp)
    refine ⟨{x,y},insert_subset hx (singleton_subset_iff.mpr hy),by simp [ne],?_⟩
    rw [sum_pair ne,e]
    ext <;> simp [← two_mul,show (2:ZMod 2) = 0 by exact_mod_cast ZMod.natCast_self 2]
  have hp' : 2 < p := by omega
  by_contra! av
  change Avoid f s at av
  have eq := partition f av size
  have m := minusOne f av (by omega) (by omega)
  have a := count1 f hp' size (fun _ => 1)
  simp only [mul_one, (CW f s (by omega)).2 (by omega) 1] at a
  let g (k : ℕ) : ZMod p := ((s.card-k).choose p : ℕ)
  have w : (∑ t ∈ s.powerset, wt f 0 t * g t.card) =
      ∑ t ∈ s.powerset, wt f 1 t * g t.card := by
    unfold g
    rw [weighted,weighted]
    apply sum_congr rfl
    intro u hu
    obtain ⟨us,cu⟩ := mem_powersetCard.mp hu
    exact (CW f _ (by rw [card_sdiff_of_subset us]; omega)).1
  rw [count0 f av (by omega),count1 f hp' size,m] at w
  have v0 : g 0 = 3 := by
    unfold g; rw [luc,Nat.div_eq_of_lt_le (k := 3) (by omega) (by omega)]; norm_num
  have v1 : g (p-1) = 2 := by
    unfold g; rw [luc,Nat.div_eq_of_lt_le (k := 2) (by omega) (by omega)]; norm_num
  have v2 : g (2*p-1) = 1 := by
    unfold g; rw [luc,Nat.div_eq_of_lt_le (k := 1) (by omega) (by omega)]; norm_num
  have v3 : g (3*p-1) = 0 := by
    unfold g; rw [luc,Nat.div_eq_of_lt_le (k := 0) (by omega) (by omega)]; norm_num
  have v : g (2*p) = 1 := by
    unfold g; rw [luc,Nat.div_eq_of_lt_le (k := 1) (by omega) (by omega)]; norm_num
  rw [v0,v1,v2,v3,v] at w
  have two : (2:ZMod p) ≠ 0 := by
    exact_mod_cast (show ((2 : ℕ) : ZMod p) ≠ 0 by
      rw [Ne,ZMod.natCast_eq_zero_iff]; exact Nat.not_dvd_of_pos_of_lt (by decide) hp')
  apply two
  linear_combination w - a + eq

private lemma remaining {n m k s t : ℕ} (hs : 4*(m*n)-3 ≤ s) (hk : k+1 ≤ 4*m-3)
    (ub : t ≤ k*n) : 4*n-3 ≤ s-t := by
  have l := Nat.mul_le_mul_right n (show k+4 ≤ 4*m by omega)
  rw [add_mul,mul_assoc] at l
  omega

-- Lift a pair of integer sequences through prime factorization.
private lemma pairEGZ {α : Type*} {n : ℕ} {s : Finset α}
    (a b : α → ℤ) (hs : 4*n-3 ≤ s.card) :
    ∃ t ⊆ s, t.card = n ∧ (n:ℤ) ∣ ∑ i ∈ t, a i ∧ (n:ℤ) ∣ ∑ i ∈ t, b i := by
  classical
  induction n using Nat.prime_composite_induction generalizing α with
  | zero => exact ⟨∅,by simp⟩
  | one => simpa using exists_subset_card_eq hs
  | prime p hp =>
    letI : Fact p.Prime := ⟨hp⟩
    obtain ⟨u,us,cu⟩ := exists_subset_card_eq hs
    obtain ⟨t,tu,ct,z⟩ := primeCase (p := p) (fun i => (a i,b i)) u cu
    refine ⟨t,tu.trans us,ct,?_⟩
    simpa only [Prod.ext_iff,Prod.fst_sum,Prod.snd_sum,Prod.fst_zero,Prod.snd_zero,← Int.cast_sum,
      ZMod.intCast_zmod_eq_zero_iff_dvd] using z
  | composite m hm ihm n hn ihn =>
    have packs : ∀ k ≤ 4*m-3, ∃ A : Finset (Finset α), A.card = k ∧
        (A : Set (Finset α)).Pairwise Disjoint ∧
        ∀ ⦃t⦄, t ∈ A → t ⊆ s ∧ t.card = n ∧
          (n:ℤ) ∣ ∑ i ∈ t, a i ∧ (n:ℤ) ∣ ∑ i ∈ t, b i := by
      intro k hk
      induction k with
      | zero => exact ⟨∅,by simp⟩
      | succ k ih =>
        obtain ⟨A,ca,dis,H⟩ := ih (by omega)
        have rem : 4*n-3 ≤ (s \ A.biUnion (fun x => x)).card := by
          refine le_trans ?_ (le_card_sdiff ..)
          have ub : (A.biUnion (fun x => x)).card ≤ k*n := by
            apply card_biUnion_le.trans
            rw [sum_const_nat (m := n) (fun t ht => (H ht).2.1),ca]
          exact remaining hs hk ub
        obtain ⟨u,ht,cu,ua,ub⟩ := ihn a b rem
        have fresh : u ∉ A := by
          intro hu
          have z : Disjoint u u := sdiff_disjoint.mono ht (subset_biUnion_of_mem id hu)
          have := disjoint_self.mp z
          simp [this] at cu
          omega
        refine ⟨insert u A,by rw [card_insert_of_notMem fresh,ca],?_,?_⟩
        · simp only [coe_insert,Set.pairwise_insert_of_symm,mem_coe,ne_eq]
          exact ⟨dis,fun t ht' _ => sdiff_disjoint.mono ht (subset_biUnion_of_mem id ht')⟩
        intro t h
        rcases mem_insert.mp h with rfl|h
        · exact ⟨ht.trans sdiff_subset,cu,ua,ub⟩
        exact H h
    obtain ⟨A,ca,dis,H⟩ := packs _ le_rfl
    obtain ⟨B,sub,cb,da,db⟩ := ihm (fun t => (∑ i ∈ t, a i) / n)
      (fun t => (∑ i ∈ t, b i) / n) ca.ge
    have total (c : α → ℤ) (dv : ∀ t ∈ B, (n:ℤ) ∣ ∑ i ∈ t, c i)
        (d : (m:ℤ) ∣ ∑ t ∈ B, (∑ i ∈ t, c i) / n) :
        ((↑(m*n)):ℤ) ∣ ∑ i ∈ B.biUnion (fun x => x), c i := by
      rw [sum_biUnion (dis.mono sub),Int.natCast_mul,mul_comm,← Int.dvd_div_iff_mul_dvd,
        Int.sum_div]
      · exact d
      · exact dv
      · exact dvd_sum dv
    refine ⟨B.biUnion (fun x => x),biUnion_subset.mpr (fun t ht => (H (sub ht)).1),?_,
      total a (fun t ht => (H (sub ht)).2.2.1) da,
      total b (fun t ht => (H (sub ht)).2.2.2) db⟩
    rw [card_biUnion (dis.mono sub), sum_const_nat (fun t ht => (H (sub ht)).2.1), cb]

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  letI : NeZero n := ⟨by omega⟩
  obtain ⟨s,_,cs,da,db⟩ := pairEGZ (n := n) (s := univ)
    (fun i => (f i).1.val) (fun i => (f i).2.val) (by simp)
  refine ⟨s,cs,Prod.ext ?_ ?_⟩
  · simpa [Prod.fst_sum,Prod.snd_sum] using (ZMod.intCast_zmod_eq_zero_iff_dvd _ n).mpr da
  · simpa [Prod.fst_sum,Prod.snd_sum] using (ZMod.intCast_zmod_eq_zero_iff_dvd _ n).mpr db

#print axioms problem8